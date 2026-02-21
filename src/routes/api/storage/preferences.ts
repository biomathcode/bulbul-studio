import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { STORAGE_MODE_VALUES, STORAGE_PROVIDER_VALUES } from '~/server/storage/constants';
import { getOrCreateStoragePreferences, listUserIntegrations, updateStoragePreferences } from '~/server/storage/service';
import { requireUserSession } from '~/server/auth/session';

const updatePreferencesSchema = z.object({
  mode: z.enum(STORAGE_MODE_VALUES),
  activeProvider: z.enum(STORAGE_PROVIDER_VALUES).nullable().optional(),
});

export const Route = createFileRoute('/api/storage/preferences')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await requireUserSession(request);
        const preferences = await getOrCreateStoragePreferences(session.user.id);
        const integrations = await listUserIntegrations(session.user.id);

        return Response.json({
          mode: preferences.mode,
          activeProvider: preferences.activeProvider,
          integrations,
        });
      },
      PUT: async ({ request }) => {
        const session = await requireUserSession(request);
        const payload = await request.json();
        const parsed = updatePreferencesSchema.safeParse(payload);

        if (!parsed.success) {
          return Response.json(
            {
              error: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
            },
            { status: 400 },
          );
        }

        const next = await updateStoragePreferences(session.user.id, {
          mode: parsed.data.mode,
          activeProvider: parsed.data.activeProvider,
        });

        return Response.json({
          mode: next.mode,
          activeProvider: next.activeProvider,
          updatedAt: next.updatedAt.toISOString(),
        });
      },
    },
  },
});
