import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { normalizeStoryScript, storyScriptSchema } from '~/lib/story-script';
import { requireUserSession } from '~/server/auth/session';
import { getStoryForUser, updateStoryScriptForUser } from '~/server/stories/service';

const updateStoryBodySchema = z.object({
  script: storyScriptSchema,
});

export const Route = createFileRoute('/api/stories/$id')({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const session = await requireUserSession(request);
        const story = await getStoryForUser(session.user.id, params.id);

        if (!story) {
          return Response.json({ error: 'Story not found.' }, { status: 404 });
        }

        return Response.json({ story });
      },
      PUT: async ({ request, params }) => {
        const session = await requireUserSession(request);
        const payload = await request.json();
        const parsed = updateStoryBodySchema.safeParse(payload);

        if (!parsed.success) {
          return Response.json(
            {
              error: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
            },
            { status: 400 },
          );
        }

        const sanitizedScript = normalizeStoryScript(parsed.data.script, '');
        const story = await updateStoryScriptForUser(session.user.id, params.id, sanitizedScript);

        if (!story) {
          return Response.json({ error: 'Story not found.' }, { status: 404 });
        }

        return Response.json({ story });
      },
    },
  },
});
