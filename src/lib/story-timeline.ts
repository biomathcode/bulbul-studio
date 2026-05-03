import { z } from 'zod';

export const timelineClipSchema = z.object({
  id: z.string().min(1),
  name: z.string().default('Clip'),
  trackName: z.string().default('Track'),
  audioOutputId: z.string().nullable().optional(),
  cloudAssetId: z.string().nullable().optional(),
  remoteUrl: z.string().nullable().optional(),
  mimeType: z.string().nullable().optional(),
  source: z.enum(['generated', 'recorded', 'uploaded', 'seed']).default('generated'),
  startSample: z.number().finite().default(0),
  durationSamples: z.number().finite().default(0),
  offsetSamples: z.number().finite().default(0),
  sourceDurationSamples: z.number().finite().nullable().optional(),
  sampleRate: z.number().finite().positive().default(44100),
  durationMs: z.number().finite().nullable().optional(),
  storyId: z.string().nullable().optional(),
  dialogueId: z.string().nullable().optional(),
  text: z.string().nullable().optional(),
  languageCode: z.string().nullable().optional(),
  characterId: z.string().nullable().optional(),
  characterName: z.string().nullable().optional(),
  createdAt: z.string().nullable().optional(),
});

export const timelineTrackSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  clips: z.array(timelineClipSchema).default([]),
});

export const storyTimelineSchema = z.object({
  version: z.literal(1).default(1),
  tracks: z.array(timelineTrackSchema).default([]),
  selectedInputCharacterId: z.string().nullable().optional(),
  updatedAt: z.string().nullable().optional(),
});

export type TimelineClip = z.infer<typeof timelineClipSchema>;
export type TimelineTrack = z.infer<typeof timelineTrackSchema>;
export type StoryTimeline = z.infer<typeof storyTimelineSchema>;

export function normalizeStoryTimeline(input: unknown): StoryTimeline {
  const parsed = storyTimelineSchema.safeParse(input);
  if (parsed.success) {
    return parsed.data;
  }

  return {
    version: 1,
    tracks: [],
    selectedInputCharacterId: null,
    updatedAt: null,
  };
}
