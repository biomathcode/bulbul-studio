import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { requireUserSession } from '~/server/auth/session';
import { generateSpeechBase64 } from '~/server/audio/tts';
import { persistAudioForUser } from '~/server/storage/service';

const GENERATE_BODY_SCHEMA = z.object({
  text: z.string().min(1),
  voice: z.string().min(1),
  languageCode: z.string().min(1),
  storyId: z.string().min(1).optional(),
  dialogueId: z.string().min(1).optional(),
  characterId: z.string().min(1).optional(),
  characterName: z.string().min(1).optional(),
});

function getWavDurationMs(bytes: Buffer): number | null {
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') {
    return null;
  }

  let offset = 12;
  let byteRate = 0;
  let dataBytes = 0;

  while (offset + 8 <= bytes.length) {
    const chunkId = bytes.toString('ascii', offset, offset + 4);
    const chunkSize = bytes.readUInt32LE(offset + 4);
    const chunkStart = offset + 8;

    if (chunkId === 'fmt ' && chunkStart + 16 <= bytes.length) {
      byteRate = bytes.readUInt32LE(chunkStart + 8);
    }

    if (chunkId === 'data') {
      dataBytes = chunkSize;
      break;
    }

    offset = chunkStart + chunkSize + (chunkSize % 2);
  }

  if (byteRate <= 0 || dataBytes <= 0) {
    return null;
  }

  return Math.round((dataBytes / byteRate) * 1000);
}

export const Route = createFileRoute('/api/audio/generate')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const session = await requireUserSession(request);
        const payload = await request.json();

        const parsed = GENERATE_BODY_SCHEMA.safeParse(payload);
        if (!parsed.success) {
          return Response.json(
            {
              error: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
            },
            { status: 400 },
          );
        }

        const audioBase64 = await generateSpeechBase64(parsed.data);
        if (!audioBase64) {
          return Response.json({ error: 'No audio returned from TTS service.' }, { status: 502 });
        }

        const audioBytes = Buffer.from(audioBase64, 'base64');
        const durationMs = getWavDurationMs(audioBytes);
        const persist = await persistAudioForUser({
          userId: session.user.id,
          source: 'generated',
          mimeType: 'audio/wav',
          bytes: audioBytes,
          originalName: `generated-${Date.now()}.wav`,
          durationMs,
          storyId: parsed.data.storyId ?? null,
          text: parsed.data.text,
          languageCode: parsed.data.languageCode,
          characterId: parsed.data.characterId ?? null,
          characterName: parsed.data.characterName ?? null,
          metadata: {
            dialogueId: parsed.data.dialogueId ?? null,
            voice: parsed.data.voice,
          },
        });

        return Response.json({
          audioBase64,
          mimeType: 'audio/wav',
          durationMs,
          persistTarget: persist.persistTarget,
          cloudAsset: persist.cloudAsset ?? null,
          warning: persist.warning ?? null,
        });
      },
    },
  },
});
