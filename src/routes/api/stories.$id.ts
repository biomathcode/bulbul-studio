import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { normalizeStoryScript, storyScriptSchema } from '~/lib/story-script';
import { normalizeStoryTimeline, storyTimelineSchema } from '~/lib/story-timeline';
import { requireUserSession } from '~/server/auth/session';
import { getStoryForUser, updateStoryForUser } from '~/server/stories/service';

const updateStoryBodySchema = z.object({
  script: storyScriptSchema.optional(),
  timeline: storyTimelineSchema.optional(),
}).refine((value) => value.script || value.timeline, {
  message: 'script or timeline is required',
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

        const story = await updateStoryForUser(session.user.id, params.id, {
          script: parsed.data.script ? normalizeStoryScript(parsed.data.script, '') : undefined,
          timeline: parsed.data.timeline ? normalizeStoryTimeline(parsed.data.timeline) : undefined,
        });

        if (!story) {
          return Response.json({ error: 'Story not found.' }, { status: 404 });
        }

        return Response.json({ story });
      },
    },
  },
});
