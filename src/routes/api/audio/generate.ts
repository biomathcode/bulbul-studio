import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { requireUserSession } from '~/server/auth/session';
import { generateSpeechBase64 } from '~/server/audio/tts';
import { persistAudioForUser } from '~/server/storage/service';

const GENERATE_BODY_SCHEMA = z.object({
  text: z.string().min(1),
  voice: z.string().min(1),
  languageCode: z.string().min(1),
});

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

        const persist = await persistAudioForUser({
          userId: session.user.id,
          source: 'generated',
          mimeType: 'audio/wav',
          bytes: Buffer.from(audioBase64, 'base64'),
          originalName: `generated-${Date.now()}.wav`,
          durationMs: null,
        });

        return Response.json({
          audioBase64,
          mimeType: 'audio/wav',
          persistTarget: persist.persistTarget,
          cloudAsset: persist.cloudAsset ?? null,
          warning: persist.warning ?? null,
        });
      },
    },
  },
});
