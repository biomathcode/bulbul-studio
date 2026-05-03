import { createClipFromSeconds, type ClipTrack } from '@waveform-playlist/core';
import * as Tone from 'tone';

export function base64ToBlob(base64: string, mime: string): Blob {
  const byteChars = atob(base64);
  const byteNumbers = new Array(byteChars.length);

  for (let i = 0; i < byteChars.length; i++) {
    byteNumbers[i] = byteChars.charCodeAt(i);
  }

  return new Blob([new Uint8Array(byteNumbers)], { type: mime });
}

export function getTrackEndTime(track: ClipTrack): number {
  return track.clips.reduce((maxTime, clip: any) => {
    const sampleRate = Number(clip?.sampleRate || clip?.audioBuffer?.sampleRate || 44100);
    const start =
      Number.isFinite(Number(clip?.startSample)) && sampleRate > 0
        ? Number(clip.startSample) / sampleRate
        : Number(clip?.startTime ?? 0);
    const duration =
      Number.isFinite(Number(clip?.durationSamples)) && sampleRate > 0
        ? Number(clip.durationSamples) / sampleRate
        : Number(clip?.duration ?? clip?.audioBuffer?.duration ?? 0);
    return Math.max(maxTime, start + duration);
  }, 0);
}

export function getTimelineEndTime(tracks: ClipTrack[]): number {
  return tracks.reduce((maxTime, track) => Math.max(maxTime, getTrackEndTime(track)), 0);
}

export function appendAudioBufferToTrackAtTime(
  tracks: ClipTrack[],
  targetTrackName: string,
  audioBuffer: AudioBuffer,
  clipName: string,
  startTime: number,
  metadata?: Record<string, unknown>,
): ClipTrack[] {
  return tracks.map((track) => {
    if (track.name !== targetTrackName) {
      return track;
    }

    const clip = createClipFromSeconds({
      audioBuffer,
      startTime,
      duration: audioBuffer.duration,
      offset: 0,
      name: clipName,
    });

    return {
      ...track,
      clips: [...track.clips, { ...clip, metadata }],
    };
  });
}

export function appendAudioBufferToTrack(
  tracks: ClipTrack[],
  targetTrackName: string,
  audioBuffer: AudioBuffer,
  clipName: string,
  metadata?: Record<string, unknown>,
): ClipTrack[] {
  const targetTrack = tracks.find((track) => track.name === targetTrackName);
  const startTime = targetTrack ? getTrackEndTime(targetTrack) : 0;
  return appendAudioBufferToTrackAtTime(tracks, targetTrackName, audioBuffer, clipName, startTime, metadata);
}

export type ClipEffectId = 'distortion' | 'delay' | 'lowpass' | 'highpass' | 'bitcrusher' | 'chorus';

function getClipTimingInSeconds(clip: any): { offset: number; duration: number } {
  const fallbackSampleRate = clip?.audioBuffer?.sampleRate || 44100;
  const sampleRate = Number(clip?.sampleRate || fallbackSampleRate);
  const offset = Number(clip?.offsetSamples || 0) / sampleRate;
  const durationSamples = Number(clip?.durationSamples || clip?.audioBuffer?.length || 0);
  const duration = durationSamples / sampleRate;
  return { offset, duration: Math.max(0.01, duration) };
}

export async function processClipAudioBufferWithEffect(clip: any, effectId: ClipEffectId): Promise<AudioBuffer> {
  if (!clip?.audioBuffer) {
    throw new Error('Selected clip has no loaded audio buffer.');
  }

  const sourceBuffer: AudioBuffer = clip.audioBuffer;
  const { offset, duration } = getClipTimingInSeconds(clip);

  const rendered = await Tone.Offline(() => {
    const player = new Tone.Player(sourceBuffer);
    let node: Tone.ToneAudioNode = player;

    if (effectId === 'distortion') {
      node = node.connect(new Tone.Distortion(0.35));
    } else if (effectId === 'delay') {
      node = node.connect(new Tone.FeedbackDelay('8n', 0.3));
    } else if (effectId === 'lowpass') {
      node = node.connect(new Tone.Filter(1200, 'lowpass'));
    } else if (effectId === 'highpass') {
      node = node.connect(new Tone.Filter(240, 'highpass'));
    } else if (effectId === 'bitcrusher') {
      node = node.connect(new Tone.BitCrusher(4));
    } else if (effectId === 'chorus') {
      const chorus = new Tone.Chorus(4, 2.5, 0.25).start();
      node = node.connect(chorus);
    }

    node.toDestination();
    player.start(0, offset, duration);
  }, duration, sourceBuffer.numberOfChannels, sourceBuffer.sampleRate);

  const processed = rendered.get();
  if (!processed) {
    throw new Error('Failed to render effected clip.');
  }

  return processed;
}

export function buildClipWithProcessedAudio(clip: any, processed: AudioBuffer, effectId: ClipEffectId): any {
  return {
    ...clip,
    audioBuffer: processed,
    sampleRate: processed.sampleRate,
    sourceDurationSamples: processed.length,
    offsetSamples: 0,
    durationSamples: processed.length,
    waveformData: undefined,
    name: clip?.name ? `${clip.name} [${effectId}]` : `Clip [${effectId}]`,
  };
}
