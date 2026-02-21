import { createFileRoute } from '@tanstack/react-router';

import { requireUserSession } from '~/server/auth/session';
import { listCloudAssetsForUser } from '~/server/storage/service';

export const Route = createFileRoute('/api/storage/assets')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await requireUserSession(request);
        const assets = await listCloudAssetsForUser(session.user.id);

        return Response.json({ assets });
      },
    },
  },
});
