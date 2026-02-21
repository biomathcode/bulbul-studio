import { SarvamAIClient } from 'sarvamai';

import { getServerEnv } from '~/server/config/env';

let cachedClient: SarvamAIClient | null = null;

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

export function createSpeakerIdFromVoiceName(voiceName: string): string {
  return voiceName.trim().toLowerCase();
}

export async function generateSpeechBase64(input: {
  text: string;
  voice: string;
  languageCode: string;
}): Promise<string | null> {
  const client = getSarvamClient();
  const response = await client.textToSpeech.convert({
    text: input.text,
    target_language_code: input.languageCode as any,
    speaker: createSpeakerIdFromVoiceName(input.voice) as any,
    pace: 1.1,
    speech_sample_rate: 22050,
    enable_preprocessing: true,
    model: 'bulbul:v3',
  });

  return response?.audios?.[0] ?? null;
}
