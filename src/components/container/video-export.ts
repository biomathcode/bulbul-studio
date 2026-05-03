import { type AudioClip, type ClipTrack } from '@waveform-playlist/core';
import type { StoryDialogue } from '~/lib/story-script';

type VideoExportFormat = 'mp4' | 'webm';

interface CaptionCue {
  id: string;
  trackName: string;
  clipName: string;
  text: string;
  start: number;
  end: number;
}

interface VideoExportOptions {
  tracks: ClipTrack[];
  dialogues: StoryDialogue[];
  castMembers: Array<{ id: string; name: string }>;
  format: VideoExportFormat;
  onProgress?: (message: string) => void;
}

const EXPORT_WIDTH = 1280;
const EXPORT_HEIGHT = 720;
const EXPORT_FPS = 24;
const MIX_SAMPLE_RATE = 48000;

function getClipStart(clip: AudioClip): number {
  const sampleRate = Number(clip.sampleRate || clip.audioBuffer?.sampleRate || MIX_SAMPLE_RATE);
  return sampleRate > 0 ? clip.startSample / sampleRate : 0;
}

function getClipDuration(clip: AudioClip): number {
  const sampleRate = Number(clip.sampleRate || clip.audioBuffer?.sampleRate || MIX_SAMPLE_RATE);
  return sampleRate > 0 ? clip.durationSamples / sampleRate : clip.audioBuffer?.duration ?? 0;
}

function getClipOffset(clip: AudioClip): number {
  const sampleRate = Number(clip.sampleRate || clip.audioBuffer?.sampleRate || MIX_SAMPLE_RATE);
  return sampleRate > 0 ? clip.offsetSamples / sampleRate : 0;
}

function formatTimestamp(seconds: number): string {
  const safeSeconds = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(safeSeconds / 60);
  const remainingSeconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainingSeconds).padStart(2, '0')}`;
}

function getDialogueTextForClip(clip: AudioClip, trackName: string, dialogues: StoryDialogue[], castMembers: Array<{ id: string; name: string }>): string {
  const lineMatch = clip.name?.match(/\bLine\s+(\d+)\b/i);
  const lineNumber = lineMatch ? Number(lineMatch[1]) : NaN;
  if (!Number.isFinite(lineNumber) || lineNumber < 1) {
    return clip.name || trackName;
  }

  const member = castMembers.find((castMember) => castMember.name === trackName);
  const matchingDialogues = member ? dialogues.filter((dialogue) => dialogue.speakerId === member.id) : dialogues;
  const matchedDialogue = matchingDialogues[lineNumber - 1] ?? dialogues[lineNumber - 1];
  return matchedDialogue?.text?.trim() || clip.name || trackName;
}

function buildCaptionCues(
  tracks: ClipTrack[],
  dialogues: StoryDialogue[],
  castMembers: Array<{ id: string; name: string }>,
): CaptionCue[] {
  return tracks
    .flatMap((track) =>
      track.clips.map((clip) => {
        const start = getClipStart(clip);
        const duration = getClipDuration(clip);
        return {
          id: clip.id,
          trackName: track.name,
          clipName: clip.name || track.name,
          text: getDialogueTextForClip(clip, track.name, dialogues, castMembers),
          start,
          end: start + duration,
        };
      }),
    )
    .filter((cue) => cue.end > cue.start)
    .sort((a, b) => a.start - b.start);
}

function getTimelineDuration(tracks: ClipTrack[]): number {
  return tracks.reduce((maxDuration, track) => {
    return Math.max(
      maxDuration,
      ...track.clips.map((clip) => getClipStart(clip) + getClipDuration(clip)),
    );
  }, 0);
}

async function mixTimelineAudio(tracks: ClipTrack[], duration: number): Promise<AudioBuffer> {
  const offlineContext = new OfflineAudioContext(2, Math.ceil(Math.max(duration, 0.5) * MIX_SAMPLE_RATE), MIX_SAMPLE_RATE);
  const soloedTracks = tracks.filter((track) => track.soloed);
  const playableTracks = soloedTracks.length ? soloedTracks : tracks.filter((track) => !track.muted);

  playableTracks.forEach((track) => {
    track.clips.forEach((clip) => {
      if (!clip.audioBuffer) {
        return;
      }

      const source = offlineContext.createBufferSource();
      const gain = offlineContext.createGain();
      source.buffer = clip.audioBuffer;
      gain.gain.value = Math.max(0, track.volume ?? 1) * Math.max(0, clip.gain ?? 1);
      source.connect(gain).connect(offlineContext.destination);
      source.start(getClipStart(clip), getClipOffset(clip), Math.max(0.01, getClipDuration(clip)));
    });
  });

  return offlineContext.startRendering();
}

function wrapText(context: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let currentLine = '';

  words.forEach((word) => {
    const nextLine = currentLine ? `${currentLine} ${word}` : word;
    if (context.measureText(nextLine).width <= maxWidth || !currentLine) {
      currentLine = nextLine;
      return;
    }

    lines.push(currentLine);
    currentLine = word;
  });

  if (currentLine) {
    lines.push(currentLine);
  }

  if (lines.length <= maxLines) {
    return lines;
  }

  const visibleLines = lines.slice(0, maxLines);
  const lastLine = visibleLines[maxLines - 1] ?? '';
  visibleLines[maxLines - 1] = `${lastLine.replace(/\s+$/, '')}...`;
  return visibleLines;
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  context.closePath();
}
function drawVideoFrame(
  context: CanvasRenderingContext2D,
  cues: CaptionCue[],
  timestamp: number,
  duration: number,
) {
  // Clear frame
  context.clearRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

  // Background gradient
  const gradient = context.createLinearGradient(
    0,
    0,
    EXPORT_WIDTH,
    EXPORT_HEIGHT,
  );
  gradient.addColorStop(0, '#101820');
  gradient.addColorStop(0.45, '#1f2a44');
  gradient.addColorStop(1, '#0f172a');

  context.fillStyle = gradient;
  context.fillRect(0, 0, EXPORT_WIDTH, EXPORT_HEIGHT);

  // Decorative bars
  context.fillStyle = 'rgba(255, 255, 255, 0.08)';
  for (let i = 0; i < 12; i += 1) {
    const x = 80 + i * 108;
    const height = 120 + Math.sin(timestamp * 1.6 + i) * 58;

    roundedRect(context, x, 280 - height / 2, 42, height, 20);
    context.fill();
  }

  // Header
  context.fillStyle = '#f8fafc';
  context.textAlign = 'left';
  context.font =
    '700 46px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  context.fillText('Bulbul Studio', 72, 92);

  // Timeline status
  context.font =
    '500 24px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  context.fillStyle = 'rgba(248, 250, 252, 0.72)';

  context.fillText(
    `Timeline export · ${formatTimestamp(timestamp)} / ${formatTimestamp(duration)}`,
    74,
    132,
  );

  // Progress bar
  const progressWidth = 1040;
  const progressX = 120;
  const progressY = 630;

  roundedRect(context, progressX, progressY, progressWidth, 10, 5);
  context.fillStyle = 'rgba(255, 255, 255, 0.18)';
  context.fill();

  roundedRect(
    context,
    progressX,
    progressY,
    progressWidth * Math.min(1, timestamp / Math.max(0.01, duration)),
    10,
    5,
  );

  context.fillStyle = '#22c55e';
  context.fill();

  // Subtitle cue matching (frame-window tolerant)
  const frameWindow = 1 / EXPORT_FPS;

  const activeCues = cues.filter(
    (cue) =>
      timestamp + frameWindow >= cue.start &&
      timestamp < cue.end,
  );

  if (!activeCues.length) {
    return;
  }

  // Combine overlapping subtitles
  const subtitleText = activeCues
    .map((cue) => cue.text.trim())
    .join('\n');

  // Subtitle styling
  context.textAlign = 'center';
  context.font =
    '700 38px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';

  const lines = wrapText(
    context,
    subtitleText.replace(/\n/g, ' '),
    980,
    3,
  );

  // Bottom subtitle area
  const lineHeight = 48;
  const subtitleY = EXPORT_HEIGHT - 140;

  // Shadow for readability
  context.shadowColor = 'rgba(0, 0, 0, 0.9)';
  context.shadowBlur = 18;
  context.lineWidth = 8;
  context.strokeStyle = 'rgba(0, 0, 0, 0.85)';
  context.fillStyle = '#ffffff';

  // Draw subtitle lines
  lines.forEach((line, index) => {
    const y =
      subtitleY - (lines.length - 1 - index) * lineHeight;

    // Outline (stroke)
    context.strokeText(
      line,
      EXPORT_WIDTH / 2,
      y,
    );

    // Fill
    context.fillText(
      line,
      EXPORT_WIDTH / 2,
      y,
    );
  });

  // Reset shadow state
  context.shadowBlur = 0;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function buildWebVtt(cues: CaptionCue[]): string {
  const formatVttTime = (seconds: number) => {
    const safeSeconds = Math.max(0, seconds);
    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const wholeSeconds = Math.floor(safeSeconds % 60);
    const milliseconds = Math.round((safeSeconds - Math.floor(safeSeconds)) * 1000);
    return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(wholeSeconds).padStart(2, '0')}.${String(milliseconds).padStart(3, '0')}`;
  };

  return [
    'WEBVTT',
    '',
    ...cues.flatMap((cue, index) => [
      String(index + 1),
      `${formatVttTime(cue.start)} --> ${formatVttTime(cue.end)}`,
      `${cue.trackName}: ${cue.text}`,
      '',
    ]),
  ].join('\n');
}

export async function exportTimelineVideo({
  tracks,
  dialogues,
  castMembers,
  format,
  onProgress,
}: VideoExportOptions): Promise<void> {
  const duration = getTimelineDuration(tracks);
  if (!duration) {
    throw new Error('Add at least one audio clip before exporting a video.');
  }

  const cues = buildCaptionCues(tracks, dialogues, castMembers);
  onProgress?.('Mixing timeline audio...');
  const mixedAudio = await mixTimelineAudio(tracks, duration);

  onProgress?.('Preparing video encoder...');
  const {
    AudioBufferSource,
    BufferTarget,
    CanvasSource,
    Mp4OutputFormat,
    Output,
    QUALITY_HIGH,
    TextSubtitleSource,
    WebMOutputFormat,
  } = await import('mediabunny');

  const canvas = document.createElement('canvas');
  canvas.width = EXPORT_WIDTH;
  canvas.height = EXPORT_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Unable to create a canvas renderer for video export.');
  }

  const target = new BufferTarget();
  const output = new Output({
    format: format === 'mp4' ? new Mp4OutputFormat() : new WebMOutputFormat(),
    target,
  });

  const videoSource = new CanvasSource(canvas, {
    codec: format === 'mp4' ? 'avc' : 'vp9',
    bitrate: QUALITY_HIGH,
    keyFrameInterval: 2,
  });
  const audioSource = new AudioBufferSource({
    codec: format === 'mp4' ? 'aac' : 'opus',
    bitrate: 160_000,
  });
  const subtitleSource = new TextSubtitleSource('webvtt');

  output.addVideoTrack(videoSource, { languageCode: 'eng' });
  output.addAudioTrack(audioSource, { languageCode: 'eng' });
  output.addSubtitleTrack(subtitleSource, { languageCode: 'eng' });
  output.setMetadataTags({
    title: 'Bulbul Studio timeline export',
    description: 'Audio timeline export with burned-in captions and WebVTT subtitles.',
  });

  await output.start();

  await audioSource.add(mixedAudio);


  const frameCount = Math.max(1, Math.ceil(duration * EXPORT_FPS));
  for (let frame = 0; frame <= frameCount; frame += 1) {
    const timestamp = Math.min(duration, frame / EXPORT_FPS);
    drawVideoFrame(context, cues, timestamp, duration);
    await videoSource.add(timestamp, frame === frameCount ? 1 / EXPORT_FPS : undefined, {
      keyFrame: frame % (EXPORT_FPS * 2) === 0,
    });

    if (frame % EXPORT_FPS === 0) {
      onProgress?.(`Rendering video ${Math.min(100, Math.round((frame / frameCount) * 100))}%...`);
    }
  }

  onProgress?.('Finalizing download...');
  await output.finalize();

  if (!target.buffer) {
    throw new Error('Video encoder did not return an output buffer.');
  }

  const mimeType = await output.getMimeType();
  const blob = new Blob([target.buffer], { type: mimeType });
  downloadBlob(blob, `bulbul-timeline-${Date.now()}.${format}`);
}

export type { VideoExportFormat };
