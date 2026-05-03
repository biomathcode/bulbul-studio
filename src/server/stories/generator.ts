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

let cachedClient: SarvamAIClient | null = null;
const supportedLanguageCodes = new Set<string>(LANGUAGE_SUPPORT.map((language) => language.code));
const languageLabelByCode = new Map<string, string>(LANGUAGE_SUPPORT.map((language) => [language.code, language.label]));
const supportedLanguageList = LANGUAGE_SUPPORT.map((language) => `${language.label} (${language.code})`).join(', ');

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

function buildPrompt(prompt: string, targetLanguageCode: string): Array<{ role: 'system' | 'user'; content: string }> {
  const targetLanguageLabel = languageLabelByCode.get(targetLanguageCode) ?? targetLanguageCode;

  return [
    {
      role: 'system',
      content:
        'You write concise multi-character audio stories. Return ONLY valid JSON with keys "characters" and "dialogues". ' +
        '"characters" must be 2-4 names. "dialogues" must be 10-16 items in story order. Each dialogue item must include ' +
        '"speaker", "text", and optional "languageCode". Start and end with Narrator. Keep each text under 240 characters. ' +
        `The user prompt may be written in English or romanized text, but it is only the story idea. Translate and adapt the actual dialogue text into ${targetLanguageLabel}. ` +
        `Every dialogue "text" value MUST be written in ${targetLanguageLabel}, and every dialogue "languageCode" MUST be "${targetLanguageCode}". ` +
        `Do not write English dialogue unless ${targetLanguageCode} is an English language code. ` +
        `If you intentionally code-switch, only use these language codes: ${supportedLanguageList}. ` +
        'Do not include markdown fences or extra text.',
    },
    {
      role: 'user',
      content: `Create a story script in ${targetLanguageLabel} (${targetLanguageCode}) for this prompt: ${prompt}`,
    },
  ];
}

function toStoryScriptFromModel(prompt: string, content: string, targetLanguageCode: string): StoryScript {
  const parsedJson = extractJsonFromText(content);
  const parsed = generatedStorySchema.safeParse(parsedJson);

  if (!parsed.success) {
    throw new Error(parsed.error.issues.map((issue) => issue.message).join('; '));
  }

  const narratorVoice = selectNarratorVoice();
  const usedNames = new Set<string>();
  const characters: StoryCharacter[] = parsed.data.characters.map((rawCharacter, index) => {
    const baseName = toCharacterName(rawCharacter, index);
    let name = baseName;
    let suffix = 2;
    while (usedNames.has(name.toLowerCase())) {
      name = `${baseName} ${suffix}`;
      suffix += 1;
    }
    usedNames.add(name.toLowerCase());

    return {
      id: toCharacterId(name, index),
      name,
      voice: selectCharacterVoice(index, narratorVoice),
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

    return {
      id: `dialogue-${index + 1}-${randomUUID().slice(0, 6)}`,
      speakerId,
      languageCode: normalizeLanguageCode(dialogue.languageCode ?? '', targetLanguageCode),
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

export async function generateInitialStoryScript(
  prompt: string,
  languageCode = STORY_DEFAULT_LANGUAGE_CODE,
): Promise<StoryScript> {
  const normalizedPrompt = normalizeWhitespace(prompt);
  const targetLanguageCode = normalizeLanguageCode(languageCode);

  try {
    const client = getSarvamClient();
    const response = await client.chat.completions({
      messages: buildPrompt(normalizedPrompt, targetLanguageCode),
      temperature: 0.5,
      top_p: 1,
      max_tokens: 1000,
    });

    const content = response.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Missing completion content.');
    }

    return toStoryScriptFromModel(normalizedPrompt, content, targetLanguageCode);
  } catch (error) {
    console.error('Failed to generate story script with Sarvam:', error);
    return createFallbackStoryScript(normalizedPrompt, targetLanguageCode);
  }
}
