import { createFileRoute } from '@tanstack/react-router';

import { requireUserSession } from '~/server/auth/session';
import { persistAudioForUser } from '~/server/storage/service';

export const Route = createFileRoute('/api/audio/upload-recording')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const session = await requireUserSession(request);
        const formData = await request.formData();
        const file = formData.get('audio');

        if (!(file instanceof File)) {
          return Response.json({ error: 'audio file is required' }, { status: 400 });
        }

        const durationValue = formData.get('durationMs');
        const durationMs = typeof durationValue === 'string' && durationValue.length > 0 ? Number(durationValue) : null;
        const storyId = formData.get('storyId');
        const characterId = formData.get('characterId');
        const characterName = formData.get('characterName');

        const bytes = Buffer.from(await file.arrayBuffer());
        const persist = await persistAudioForUser({
          userId: session.user.id,
          source: 'recorded',
          mimeType: file.type || 'audio/webm',
          bytes,
          originalName: file.name || `recording-${Date.now()}.webm`,
          durationMs: Number.isFinite(durationMs) ? durationMs : null,
          storyId: typeof storyId === 'string' && storyId ? storyId : null,
          characterId: typeof characterId === 'string' && characterId ? characterId : null,
          characterName: typeof characterName === 'string' && characterName ? characterName : null,
        });

        return Response.json({
          persistTarget: persist.persistTarget,
          warning: persist.warning ?? null,
          cloudAsset: persist.cloudAsset ?? null,
          mimeType: file.type || 'audio/webm',
          originalName: file.name,
        });
      },
    },
  },
});
