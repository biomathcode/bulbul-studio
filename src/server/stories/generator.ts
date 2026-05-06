import { randomUUID } from 'node:crypto';

import { SarvamAIClient } from 'sarvamai';
import { z } from 'zod';

import { LANGUAGE_SUPPORT, VOICES_DATALIST } from '~/data/voices';
import {
  STORY_DEFAULT_LANGUAGE_CODE,
  STORY_NARRATOR_ID,
  STORY_NARRATOR_NAME,
  createFallbackStoryScript,
  normalizeStoryScript,
  type StoryCharacter,
  type StoryDialogue,
  type StoryScript,
} from '~/lib/story-script';
import { getServerEnv } from '~/server/config/env';

const generatedStorySchema = z.object({
  characters: z
    .array(
      z.union([
        z.string(),
        z.object({
          name: z.string(),
        }),
      ]),
    )
    .min(1)
    .max(6),
  dialogues: z
    .array(
      z.object({
        speaker: z.string().min(1),
        text: z.string().min(1).max(4000),
        languageCode: z.string().min(2).max(20).optional(),
      }),
    )
    .min(4)
    .max(40),
});

export interface StoryGenerationCharacterInput {
  name: string;
  voice?: string;
  personality?: string;
  languageCode?: string;
}

export interface StoryGenerationInput {
  prompt: string;
  languageCode?: string;
  characters?: StoryGenerationCharacterInput[];
}

let cachedClient: SarvamAIClient | null = null;
const supportedLanguageCodes = new Set<string>(LANGUAGE_SUPPORT.map((language) => language.code));
const languageLabelByCode = new Map<string, string>(LANGUAGE_SUPPORT.map((language) => [language.code, language.label]));
const supportedLanguageList = LANGUAGE_SUPPORT.map((language) => `${language.label} (${language.code})`).join(', ');
const supportedVoices = new Set<string>(VOICES_DATALIST.map((voice) => voice.name));

function getSarvamClient(): SarvamAIClient {
  if (cachedClient) {
    return cachedClient;
  }

  const env = getServerEnv();
  cachedClient = new SarvamAIClient({
    apiSubscriptionKey: env.SARVAM_API_KEY,
  });

  return cachedClient;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function normalizeLanguageCode(languageCode: string, fallback = STORY_DEFAULT_LANGUAGE_CODE): string {
  const normalized = normalizeWhitespace(languageCode);
  if (!normalized) {
    return fallback;
  }
  return supportedLanguageCodes.has(normalized) ? normalized : fallback;
}

function slugify(value: string): string {
  return normalizeWhitespace(value)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function toCharacterName(input: string | { name: string }, index: number): string {
  const source = typeof input === 'string' ? input : input.name;
  const normalized = normalizeWhitespace(source);
  return normalized || `Character ${index + 1}`;
}

function toCharacterId(name: string, index: number): string {
  const slug = slugify(name).slice(0, 24);
  return slug ? `character-${slug}-${index + 1}` : `character-${index + 1}`;
}

function extractJsonFromText(input: string): unknown {
  const trimmed = input.trim();
  if (!trimmed) {
    throw new Error('Model returned an empty response.');
  }

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const primary = fenced?.[1]?.trim() || trimmed;

  try {
    return JSON.parse(primary);
  } catch {
    const start = primary.indexOf('{');
    const end = primary.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(primary.slice(start, end + 1));
    }
  }

  throw new Error('Could not parse JSON from model response.');
}

function selectNarratorVoice(): string {
  return VOICES_DATALIST.find((voice) => voice.name === 'Aditya')?.name ?? VOICES_DATALIST[0]?.name ?? 'Shubh';
}

function selectCharacterVoice(index: number, narratorVoice: string): string {
  const voices = VOICES_DATALIST.map((voice) => voice.name).filter((voice) => voice !== narratorVoice);
  if (!voices.length) {
    return narratorVoice;
  }

  return voices[index % voices.length] ?? narratorVoice;
}

function normalizeGenerationCharacters(
  characters: StoryGenerationCharacterInput[] | undefined,
  fallbackLanguageCode: string,
): StoryGenerationCharacterInput[] {
  const seenNames = new Set<string>();
  const nextCharacters: StoryGenerationCharacterInput[] = [];

  characters?.forEach((character) => {
    const name = normalizeWhitespace(character.name).slice(0, 80);
    if (!name || seenNames.has(name.toLowerCase())) {
      return;
    }

    seenNames.add(name.toLowerCase());
    nextCharacters.push({
      name,
      voice: supportedVoices.has(normalizeWhitespace(character.voice ?? '')) ? normalizeWhitespace(character.voice ?? '') : undefined,
      personality: normalizeWhitespace(character.personality ?? '').slice(0, 240) || undefined,
      languageCode: normalizeLanguageCode(character.languageCode ?? '', fallbackLanguageCode),
    });
  });

  return nextCharacters.slice(0, 6);
}

function buildPrompt(
  prompt: string,
  targetLanguageCode: string,
  characters: StoryGenerationCharacterInput[],
): Array<{ role: 'system' | 'user'; content: string }> {
  const targetLanguageLabel = languageLabelByCode.get(targetLanguageCode) ?? targetLanguageCode;
  const characterDirection = characters.length
    ? '\nUse this exact cast. Do not invent extra named characters unless the story needs a brief unnamed crowd voice:\n' +
      characters
        .map((character, index) => {
          const languageLabel = languageLabelByCode.get(character.languageCode ?? targetLanguageCode) ?? character.languageCode ?? targetLanguageCode;
          const personality = character.personality ? ` Personality: ${character.personality}` : '';
          return `${index + 1}. ${character.name}. Primary dialogue language: ${languageLabel} (${character.languageCode ?? targetLanguageCode}).${personality}`;
        })
        .join('\n')
    : '';

  return [
    {
      role: 'system',
      content:
        'You write concise multi-character audio stories. Return ONLY valid JSON with keys "characters" and "dialogues". ' +
        '"characters" must be 2-4 names. "dialogues" must be 10-16 items in story order. Each dialogue item must include ' +
        '"speaker", "text", and optional "languageCode". Start and end with Narrator. Keep each text under 240 characters. ' +
        `The user prompt may be written in English or romanized text, but it is only the story idea. Translate and adapt the actual dialogue text into ${targetLanguageLabel}. ` +
        `Narration and any character without an explicit language MUST be written in ${targetLanguageLabel} with languageCode "${targetLanguageCode}". ` +
        `Do not write English dialogue unless ${targetLanguageCode} is an English language code. ` +
        `If you intentionally code-switch, only use these language codes: ${supportedLanguageList}. ` +
        'When a character has a specified personality, make their dialogue and decisions reflect it. ' +
        'When a character has a specified dialogue language, use that language for their own spoken lines while keeping narration in the main story language. ' +
        'Do not include markdown fences or extra text.',
    },
    {
      role: 'user',
      content: `Create a story script in ${targetLanguageLabel} (${targetLanguageCode}) for this situation: ${prompt}${characterDirection}`,
    },
  ];
}

function toStoryScriptFromModel(
  prompt: string,
  content: string,
  targetLanguageCode: string,
  requestedCharacters: StoryGenerationCharacterInput[],
): StoryScript {
  const parsedJson = extractJsonFromText(content);
  const parsed = generatedStorySchema.safeParse(parsedJson);

  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join('; '));
  }

  const narratorVoice = selectNarratorVoice();
  const usedNames = new Set<string>();
  const requestedCharacterByName = new Map(
    requestedCharacters.map((character) => [normalizeWhitespace(character.name).toLowerCase(), character]),
  );
  const modelCharacters = requestedCharacters.length ? requestedCharacters : parsed.data.characters.map((character) => ({
    name: toCharacterName(character, 0),
  }));

  const characters: StoryCharacter[] = modelCharacters.map((rawCharacter, index) => {
    const baseName = toCharacterName(rawCharacter, index);
    let name = baseName;
    let suffix = 2;
    while (usedNames.has(name.toLowerCase())) {
      name = `${baseName} ${suffix}`;
      suffix += 1;
    }
    usedNames.add(name.toLowerCase());
    const requestedCharacter = requestedCharacterByName.get(baseName.toLowerCase());

    return {
      id: toCharacterId(name, index),
      name,
      voice: requestedCharacter?.voice || selectCharacterVoice(index, narratorVoice),
    };
  });

  const characterByName = new Map<string, string>(
    characters.map((character) => [normalizeWhitespace(character.name).toLowerCase(), character.id]),
  );

  const dialogues: StoryDialogue[] = parsed.data.dialogues.map((dialogue, index) => {
    const speakerName = normalizeWhitespace(dialogue.speaker).toLowerCase();
    const isNarrator =
      !speakerName ||
      speakerName === 'narrator' ||
      speakerName === STORY_NARRATOR_NAME.toLowerCase() ||
      speakerName.includes('narrat');

    const fallbackCharacterId = characters[index % characters.length]?.id ?? STORY_NARRATOR_ID;
    const mappedCharacterId = characterByName.get(speakerName);
    const speakerId = isNarrator ? STORY_NARRATOR_ID : mappedCharacterId ?? fallbackCharacterId;
    const speakerCharacter = characters.find((character) => character.id === speakerId);
    const requestedCharacter = speakerCharacter
      ? requestedCharacterByName.get(speakerCharacter.name.toLowerCase())
      : undefined;

    return {
      id: `dialogue-${index + 1}-${randomUUID().slice(0, 6)}`,
      speakerId,
      languageCode: normalizeLanguageCode(dialogue.languageCode ?? '', requestedCharacter?.languageCode ?? targetLanguageCode),
      text: normalizeWhitespace(dialogue.text),
    };
  });

  return normalizeStoryScript(
    {
      narrator: {
        id: STORY_NARRATOR_ID,
        name: STORY_NARRATOR_NAME,
        voice: narratorVoice,
      },
      characters,
      dialogues,
    },
    prompt,
  );
}

function createDirectedFallbackStoryScript(
  prompt: string,
  targetLanguageCode: string,
  requestedCharacters: StoryGenerationCharacterInput[],
): StoryScript {
  if (!requestedCharacters.length) {
    return createFallbackStoryScript(prompt, targetLanguageCode);
  }

  const baseScript = createFallbackStoryScript(prompt, targetLanguageCode);
  const characters = requestedCharacters.map((character, index) => ({
    id: toCharacterId(character.name, index),
    name: character.name,
    voice: character.voice || selectCharacterVoice(index, baseScript.narrator.voice),
  }));

  return normalizeStoryScript(
    {
      ...baseScript,
      characters,
      dialogues: baseScript.dialogues.map((dialogue, index) => {
        if (dialogue.speakerId === STORY_NARRATOR_ID) {
          return dialogue;
        }

        const character = characters[index % characters.length];
        const requestedCharacter = requestedCharacters.find((item) => item.name === character?.name);
        return {
          ...dialogue,
          speakerId: character?.id ?? STORY_NARRATOR_ID,
          languageCode: requestedCharacter?.languageCode ?? targetLanguageCode,
        };
      }),
    },
    prompt,
  );
}

export async function generateInitialStoryScript(input: string | StoryGenerationInput): Promise<StoryScript> {
  const normalizedInput: StoryGenerationInput = typeof input === 'string' ? { prompt: input } : input;
  const normalizedPrompt = normalizeWhitespace(normalizedInput.prompt);
  const targetLanguageCode = normalizeLanguageCode(normalizedInput.languageCode ?? STORY_DEFAULT_LANGUAGE_CODE);
  const requestedCharacters = normalizeGenerationCharacters(normalizedInput.characters, targetLanguageCode);

  try {
    const client = getSarvamClient();
    const response = await client.chat.completions({
      messages: buildPrompt(normalizedPrompt, targetLanguageCode, requestedCharacters),
      model: 'sarvam-30b',
      temperature: 0.5,
      top_p: 1,
      max_tokens: 1000,
    });

    const content = response.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Missing completion content.');
    }

    return toStoryScriptFromModel(normalizedPrompt, content, targetLanguageCode, requestedCharacters);
  } catch (error) {
    console.error('Failed to generate story script with Sarvam:', error);
    return createDirectedFallbackStoryScript(normalizedPrompt, targetLanguageCode, requestedCharacters);
  }
}
