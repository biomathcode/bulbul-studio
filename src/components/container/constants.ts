import { createTrack, type ClipTrack } from '@waveform-playlist/core';

export interface StoryCharacter {
  id: string;
  name: string;
  voice: string;
}

export interface StoryCastMember extends StoryCharacter {
  isNarrator: boolean;
}

export const NARRATOR_ID = 'narrator';
export const NARRATOR_NAME = 'Narrator';

export const INITIAL_SEED_AUDIO: Array<{ track: string; src: string; label: string }> = [

];

export function createEmptyTrack(name: string): ClipTrack {
  return createTrack({ name, clips: [], muted: false, soloed: false, volume: 1, pan: 0 });
}

export function createTemplateTracks(trackNames: string[]): ClipTrack[] {
  return trackNames.map((name) => createEmptyTrack(name));
}

export function syncTracksWithNames(tracks: ClipTrack[], trackNames: string[]): ClipTrack[] {
  const sanitizedNames = trackNames.map((name) => name.trim()).filter(Boolean);

  if (!sanitizedNames.length) {
    return tracks;
  }

  const isSameOrder =
    tracks.length === sanitizedNames.length && tracks.every((track, index) => track.name === sanitizedNames[index]);

  if (isSameOrder) {
    return tracks;
  }

  const trackByName = new Map<string, ClipTrack>();
  tracks.forEach((track) => {
    if (!trackByName.has(track.name)) {
      trackByName.set(track.name, track);
    }
  });

  return sanitizedNames.map((name) => trackByName.get(name) ?? createEmptyTrack(name));
}
