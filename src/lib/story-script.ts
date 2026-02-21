import { z } from 'zod';

import { VOICES_DATALIST } from '~/data/voices';

export const STORY_NARRATOR_ID = 'narrator';
export const STORY_NARRATOR_NAME = 'Narrator';
export const STORY_DEFAULT_LANGUAGE_CODE = 'en-IN';

const DEFAULT_NARRATOR_VOICE =
  VOICES_DATALIST.find((voice) => voice.name === 'Aditya')?.name ?? VOICES_DATALIST[0]?.name ?? 'Shubh';

const FALLBACK_CHARACTER_VOICES = VOICES_DATALIST.map((voice) => voice.name).filter((name) => name !== DEFAULT_NARRATOR_VOICE);

export const storyCharacterSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  voice: z.string().trim().min(1).max(80),
});

export const storyDialogueSchema = z.object({
  id: z.string().trim().min(1).max(120),
  speakerId: z.string().trim().min(1).max(80),
  languageCode: z.string().trim().min(2).max(20).default(STORY_DEFAULT_LANGUAGE_CODE),
  text: z.string().max(4000),
});

export const storyScriptSchema = z.object({
  narrator: storyCharacterSchema.extend({
    id: z.literal(STORY_NARRATOR_ID),
  }),
  characters: z.array(storyCharacterSchema).max(20),
  dialogues: z.array(storyDialogueSchema).max(400),
});

export type StoryCharacter = z.infer<typeof storyCharacterSchema>;
export type StoryDialogue = z.infer<typeof storyDialogueSchema>;
export type StoryScript = z.infer<typeof storyScriptSchema>;

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function slugify(value: string): string {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function fallbackCharacterVoice(index: number): string {
  return FALLBACK_CHARACTER_VOICES[index % FALLBACK_CHARACTER_VOICES.length] ?? DEFAULT_NARRATOR_VOICE;
}

function fallbackCharacterName(index: number): string {
  return `Character ${index + 1}`;
}

function buildCharacterId(name: string, index: number): string {
  const slug = slugify(name).slice(0, 24);
  return slug ? `character-${slug}-${index + 1}` : `character-${index + 1}`;
}

export function createFallbackStoryScript(
  prompt: string,
  languageCode = STORY_DEFAULT_LANGUAGE_CODE,
): StoryScript {
  const topic = normalizeWhitespace(prompt) || 'an imaginative journey';
  const fallbackLanguageCode = normalizeWhitespace(languageCode) || STORY_DEFAULT_LANGUAGE_CODE;
  const characterA = fallbackCharacterName(0);
  const characterB = fallbackCharacterName(1);
  const characterAId = buildCharacterId(characterA, 0);
  const characterBId = buildCharacterId(characterB, 1);

  return {
    narrator: {
      id: STORY_NARRATOR_ID,
      name: STORY_NARRATOR_NAME,
      voice: DEFAULT_NARRATOR_VOICE,
    },
    characters: [
      {
        id: characterAId,
        name: characterA,
        voice: fallbackCharacterVoice(0),
      },
      {
        id: characterBId,
        name: characterB,
        voice: fallbackCharacterVoice(1),
      },
    ],
    dialogues: [
      {
        id: 'dialogue-1',
        speakerId: STORY_NARRATOR_ID,
        languageCode: fallbackLanguageCode,
        text: `Tonight's tale begins with ${topic}.`,
      },
      {
        id: 'dialogue-2',
        speakerId: characterAId,
        languageCode: fallbackLanguageCode,
        text: `I can feel something unusual in the air. Are you ready for this?`,
      },
      {
        id: 'dialogue-3',
        speakerId: characterBId,
        languageCode: fallbackLanguageCode,
        text: `Always ready. If we stay together, we can handle whatever appears next.`,
      },
      {
        id: 'dialogue-4',
        speakerId: STORY_NARRATOR_ID,
        languageCode: fallbackLanguageCode,
        text: `The road ahead grows brighter, and the mystery starts to unfold.`,
      },
      {
        id: 'dialogue-5',
        speakerId: characterAId,
        languageCode: fallbackLanguageCode,
        text: `Look there, a clue! This might change everything for us.`,
      },
      {
        id: 'dialogue-6',
        speakerId: STORY_NARRATOR_ID,
        languageCode: fallbackLanguageCode,
        text: `And with steady hearts, they step into the next chapter of the story.`,
      },
    ],
  };
}

export function sanitizeStoryScript(script: StoryScript): StoryScript {
  const narratorName = normalizeWhitespace(script.narrator.name) || STORY_NARRATOR_NAME;
  const narratorVoice = normalizeWhitespace(script.narrator.voice) || DEFAULT_NARRATOR_VOICE;
  const narrator: StoryScript['narrator'] = {
    id: STORY_NARRATOR_ID,
    name: narratorName,
    voice: narratorVoice,
  };

  const nextCharacters: StoryCharacter[] = [];
  const seenCharacterIds = new Set<string>();
  const seenCharacterNames = new Set<string>();
  const reservedCharacterNames = new Set<string>([
    STORY_NARRATOR_NAME.toLowerCase(),
    narratorName.toLowerCase(),
    'narrator',
  ]);

  script.characters.forEach((character, index) => {
    const voice = normalizeWhitespace(character.voice) || fallbackCharacterVoice(index);
    const requestedName = normalizeWhitespace(character.name) || fallbackCharacterName(index);
    const baseName = reservedCharacterNames.has(requestedName.toLowerCase()) ? fallbackCharacterName(index) : requestedName;
    let name = baseName;
    let nameSuffix = 2;

    while (seenCharacterNames.has(name.toLowerCase()) || reservedCharacterNames.has(name.toLowerCase())) {
      name = `${baseName} ${nameSuffix}`;
      nameSuffix += 1;
    }

    seenCharacterNames.add(name.toLowerCase());

    const generatedIdBase = buildCharacterId(name, index);
    const baseId = normalizeWhitespace(character.id) || generatedIdBase;
    let id = baseId;
    let idSuffix = 2;

    if (id === STORY_NARRATOR_ID || seenCharacterIds.has(id)) {
      id = generatedIdBase;
      while (id === STORY_NARRATOR_ID || seenCharacterIds.has(id)) {
        id = `${generatedIdBase}-${idSuffix}`;
        idSuffix += 1;
      }
    }

    seenCharacterIds.add(id);
    nextCharacters.push({ id, name, voice });
  });

  const speakerIds = new Set<string>([narrator.id, ...nextCharacters.map((character) => character.id)]);
  const dialogues: StoryDialogue[] = script.dialogues.map((dialogue, index) => {
    const id = normalizeWhitespace(dialogue.id) || `dialogue-${index + 1}`;
    const normalizedSpeakerId = normalizeWhitespace(dialogue.speakerId);
    const speakerId = speakerIds.has(normalizedSpeakerId) ? normalizedSpeakerId : narrator.id;
    const languageCode = normalizeWhitespace(dialogue.languageCode) || STORY_DEFAULT_LANGUAGE_CODE;
    return {
      id,
      speakerId,
      languageCode,
      text: dialogue.text.slice(0, 4000),
    };
  });

  return {
    narrator,
    characters: nextCharacters,
    dialogues,
  };
}

export function normalizeStoryScript(input: unknown, prompt: string): StoryScript {
  const parsed = storyScriptSchema.safeParse(input);
  if (!parsed.success) {
    return createFallbackStoryScript(prompt);
  }

  return sanitizeStoryScript(parsed.data);
}
