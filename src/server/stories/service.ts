import { randomUUID } from 'node:crypto';

import { and, desc, eq } from 'drizzle-orm';

import { stories } from '~/db/schema';
import { STORY_DEFAULT_LANGUAGE_CODE, normalizeStoryScript, type StoryScript } from '~/lib/story-script';
import { normalizeStoryTimeline, type StoryTimeline } from '~/lib/story-timeline';
import { db } from '~/server/db';
import {
  generateInitialStoryScript,
  type StoryGenerationCharacterInput,
} from '~/server/stories/generator';

export interface StorySummary {
  id: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
}

export interface StoryDetail extends StorySummary {
  script: StoryScript;
  timeline: StoryTimeline;
}

export interface CreateStoryInput {
  prompt: string;
  languageCode?: string;
  characters?: StoryGenerationCharacterInput[];
}

function buildStoryId(prompt: string): string {
  const slug = prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

  const safeSlug = slug || 'audio-story';
  return `${safeSlug}-${Date.now().toString(36)}-${randomUUID().slice(0, 6)}`;
}

function toStorySummary(row: typeof stories.$inferSelect): StorySummary {
  return {
    id: row.id,
    prompt: row.prompt,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toStoryDetail(row: typeof stories.$inferSelect): StoryDetail {
  return {
    ...toStorySummary(row),
    script: normalizeStoryScript(row.scriptJson, row.prompt),
    timeline: normalizeStoryTimeline(row.timelineJson),
  };
}

export async function createStoryForUser(
  userId: string,
  input: string | CreateStoryInput,
  languageCode = STORY_DEFAULT_LANGUAGE_CODE,
): Promise<StoryDetail> {
  const createInput: CreateStoryInput =
    typeof input === 'string'
      ? { prompt: input, languageCode }
      : {
          prompt: input.prompt,
          languageCode: input.languageCode ?? languageCode,
          characters: input.characters,
        };
  const now = new Date();
  const script = await generateInitialStoryScript(createInput);

  const [created] = await db
    .insert(stories)
    .values({
      id: buildStoryId(createInput.prompt),
      userId,
      prompt: createInput.prompt,
      scriptJson: script,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return toStoryDetail(created);
}

export async function listStoriesForUser(userId: string, limit = 20): Promise<StorySummary[]> {
  const rows = await db
    .select()
    .from(stories)
    .where(eq(stories.userId, userId))
    .orderBy(desc(stories.createdAt))
    .limit(Math.max(1, Math.min(limit, 100)));

  return rows.map(toStorySummary);
}

export async function getStoryForUser(userId: string, storyId: string): Promise<StoryDetail | null> {
  const [story] = await db
    .select()
    .from(stories)
    .where(and(eq(stories.userId, userId), eq(stories.id, storyId)))
    .limit(1);

  if (!story) {
    return null;
  }

  return toStoryDetail(story);
}

export async function updateStoryScriptForUser(
  userId: string,
  storyId: string,
  script: StoryScript,
): Promise<StoryDetail | null> {
  const now = new Date();
  const [updated] = await db
    .update(stories)
    .set({
      scriptJson: script,
      updatedAt: now,
    })
    .where(and(eq(stories.userId, userId), eq(stories.id, storyId)))
    .returning();

  if (!updated) {
    return null;
  }

  return toStoryDetail(updated);
}

export async function updateStoryForUser(
  userId: string,
  storyId: string,
  input: {
    script?: StoryScript;
    timeline?: StoryTimeline;
  },
): Promise<StoryDetail | null> {
  const now = new Date();
  const updateValues: Partial<typeof stories.$inferInsert> = {
    updatedAt: now,
  };

  if (input.script) {
    updateValues.scriptJson = input.script;
  }

  if (input.timeline) {
    updateValues.timelineJson = input.timeline;
  }

  const [updated] = await db
    .update(stories)
    .set(updateValues)
    .where(and(eq(stories.userId, userId), eq(stories.id, storyId)))
    .returning();

  if (!updated) {
    return null;
  }

  return toStoryDetail(updated);
}
