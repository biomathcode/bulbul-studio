import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { LANGUAGE_SUPPORT } from '~/data/voices';
import { STORY_DEFAULT_LANGUAGE_CODE } from '~/lib/story-script';
import { requireUserSession } from '~/server/auth/session';
import { createStoryForUser, listStoriesForUser } from '~/server/stories/service';

const supportedLanguageCodes = new Set<string>(LANGUAGE_SUPPORT.map((language) => language.code));

const createStorySchema = z.object({
  prompt: z.string().trim().min(1).max(500),
  languageCode: z.string().trim().min(2).max(20).optional(),
  characters: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        voice: z.string().trim().min(1).max(80).optional(),
        personality: z.string().trim().max(240).optional(),
        languageCode: z.string().trim().min(2).max(20).optional(),
      }),
    )
    .max(6)
    .optional(),
});

export const Route = createFileRoute('/api/stories')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const session = await requireUserSession(request);
        const stories = await listStoriesForUser(session.user.id);
        return Response.json({ stories });
      },
      POST: async ({ request }) => {
        const session = await requireUserSession(request);
        const payload = await request.json();
        const parsed = createStorySchema.safeParse(payload);

        if (!parsed.success) {
          return Response.json(
            {
              error: parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '),
            },
            { status: 400 },
          );
        }

        const languageCode = parsed.data.languageCode || STORY_DEFAULT_LANGUAGE_CODE;
        if (!supportedLanguageCodes.has(languageCode)) {
          return Response.json({ error: `Unsupported language code: ${languageCode}` }, { status: 400 });
        }

        const unsupportedCharacterLanguage = parsed.data.characters?.find(
          (character) => character.languageCode && !supportedLanguageCodes.has(character.languageCode),
        );
        if (unsupportedCharacterLanguage?.languageCode) {
          return Response.json({ error: `Unsupported character language code: ${unsupportedCharacterLanguage.languageCode}` }, { status: 400 });
        }

        const story = await createStoryForUser(session.user.id, {
          prompt: parsed.data.prompt,
          languageCode,
          characters: parsed.data.characters,
        });
        return Response.json({ story }, { status: 201 });
      },
    },
  },
});
