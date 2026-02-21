import { createFileRoute } from '@tanstack/react-router';

import type { StorageProvider } from '~/db/schema';
import { requireUserSession } from '~/server/auth/session';
import { STORAGE_PROVIDER_VALUES } from '~/server/storage/constants';
import { deleteUserIntegration, upsertUserIntegration } from '~/server/storage/service';

function parseProvider(value: string): StorageProvider | null {
  if ((STORAGE_PROVIDER_VALUES as readonly string[]).includes(value)) {
    return value as StorageProvider;
  }

  return null;
}

export const Route = createFileRoute('/api/storage/integrations/$provider')({
  server: {
    handlers: {
      PUT: async ({ request, params }) => {
        const session = await requireUserSession(request);
        const provider = parseProvider(params.provider);

        if (!provider) {
          return Response.json({ error: 'Unsupported storage provider' }, { status: 400 });
        }

        const payload = await request.json();

        try {
          const result = await upsertUserIntegration(session.user.id, provider, payload);
          return Response.json(result);
        } catch (error) {
          return Response.json(
            {
              error: (error as Error).message,
            },
            { status: 400 },
          );
        }
      },
      DELETE: async ({ request, params }) => {
        const session = await requireUserSession(request);
        const provider = parseProvider(params.provider);

        if (!provider) {
          return Response.json({ error: 'Unsupported storage provider' }, { status: 400 });
        }

        await deleteUserIntegration(session.user.id, provider);
        return Response.json({ ok: true });
      },
    },
  },
});
