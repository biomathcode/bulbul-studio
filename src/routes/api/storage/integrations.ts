import { createFileRoute } from '@tanstack/react-router';

import { requireUserSession } from '~/server/auth/session';
import { listUserIntegrations } from '~/server/storage/service';

export const Route = createFileRoute('/api/storage/integrations')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await requireUserSession(request);
        const integrations = await listUserIntegrations(session.user.id);

        return Response.json({ integrations });
      },
    },
  },
});
