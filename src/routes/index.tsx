import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { BookOpenText, Mic2, Sparkles, WandSparkles } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ReactTransliterate, type Language } from 'react-transliterate';

import { Button } from '~/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import { Separator } from '~/components/ui/separator';
import { LANGUAGE_SUPPORT } from '~/data/voices';
import { authClient } from '~/lib/auth-client';

export const Route = createFileRoute('/')({
  component: Home,
});

const onboardingSteps = [
  {
    title: 'Start with a prompt',
    description: 'Describe your story, setting, and mood like you would in a notebook cell.',
    icon: BookOpenText,
  },
  {
    title: 'Cast your characters',
    description: 'Generate dialogues and assign distinct Bulbul voices to each character.',
    icon: Mic2,
  },
  {
    title: 'Mix and publish',
    description: 'Edit clips, layer music and effects, then export your final audio story.',
    icon: Sparkles,
  },
] as const;

type SupportedLanguageCode = (typeof LANGUAGE_SUPPORT)[number]['code'];

const TRANSLITERATION_LANGS: Record<string, Language> = {
  hi: 'hi',
  bn: 'bn',
  gu: 'gu',
  kn: 'kn',
  ml: 'ml',
  mr: 'mr',
  or: 'or',
  pa: 'pa',
  ta: 'ta',
  te: 'te',
};

const languageLabelByCode = new Map(LANGUAGE_SUPPORT.map((language) => [language.code, language.label]));

function getTransliterationLang(languageCode: string): Language | null {
  const normalized = languageCode.split('-')[0]?.toLowerCase();
  if (!normalized) {
    return null;
  }
  return TRANSLITERATION_LANGS[normalized] ?? null;
}

const starterPrompts: ReadonlyArray<{ prompt: string; languageCode: SupportedLanguageCode }> = [
  {
    prompt: 'A detective parrot investigates a midnight train mystery in Kolkata.',
    languageCode: 'en-IN',
  },
  {
    prompt: 'Ek bahadur ladki ko purane radio se bhavishya ki awaaz sunai deti hai.',
    languageCode: 'hi-IN',
  },
  {
    prompt: 'Ek bhai-bon ek jadur bot gachher niche lukono rohoshyo khuje paye.',
    languageCode: 'bn-IN',
  },
  {
    prompt: 'Oru kutti gramathil moonru nanbargal oru marma oliyai thedugirargal.',
    languageCode: 'ta-IN',
  },
  {
    prompt: 'Rendu snehitulu oka paata deepam dwara rahasya kathani kanukuntaru.',
    languageCode: 'te-IN',
  },
] as const;

interface UserStory {
  id: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
}

function buildStoryId(prompt: string) {
  const slug = prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

  const safeSlug = slug || 'audio-story';
  return `${safeSlug}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`;
}

function formatStoryDate(input: string) {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }

  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function Home() {
  const navigate = useNavigate();
  const sessionState = authClient.useSession();
  const [prompt, setPrompt] = useState('');
  const [languageCode, setLanguageCode] = useState<SupportedLanguageCode>(LANGUAGE_SUPPORT[0]?.code ?? 'en-IN');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stories, setStories] = useState<UserStory[]>([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [storiesError, setStoriesError] = useState<string | null>(null);

  const hasUser = Boolean((sessionState.data as { user?: { id?: string } } | null)?.user?.id);
  const transliterationLang = getTransliterationLang(languageCode);
  const selectedLanguageLabel = languageLabelByCode.get(languageCode) ?? 'English';

  useEffect(() => {
    if (!hasUser) {
      setStories([]);
      setStoriesError(null);
      return;
    }

    let cancelled = false;

    const loadStories = async () => {
      setStoriesLoading(true);
      setStoriesError(null);

      try {
        const response = await fetch('/api/stories');
        const payload = (await response.json()) as { stories?: UserStory[]; error?: string };

        if (!response.ok) {
          throw new Error(payload.error || `Failed to load stories (${response.status})`);
        }

        if (!cancelled) {
          setStories(payload.stories ?? []);
        }
      } catch (err) {
        if (!cancelled) {
          setStoriesError((err as Error).message || 'Failed to load stories.');
        }
      } finally {
        if (!cancelled) {
          setStoriesLoading(false);
        }
      }
    };

    void loadStories();

    return () => {
      cancelled = true;
    };
  }, [hasUser]);

  const handleCreateStory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = prompt.trim();

    if (!trimmed) {
      setError('Enter a story idea to create a notebook.');
      return;
    }

    setCreating(true);
    setError(null);

    try {
      let storyId = buildStoryId(trimmed);

      if (hasUser) {
        const response = await fetch('/api/stories', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
          },
          body: JSON.stringify({ prompt: trimmed, languageCode }),
        });
        const payload = (await response.json()) as { story?: UserStory; error?: string };
        const createdStory = payload.story;

        if (!response.ok || !createdStory) {
          throw new Error(payload.error || `Failed to create story (${response.status})`);
        }

        storyId = createdStory.id;
        setStories((prev) => [createdStory, ...prev.filter((story) => story.id !== createdStory.id)]);
      }

      setPrompt('');
      await navigate({
        to: '/stories/$id',
        params: { id: storyId },
      });
    } catch (err) {
      setError((err as Error).message || 'Failed to create the story workspace.');
    } finally {
      setCreating(false);
    }
  };

  return (
    <main className="relative min-h-[calc(100svh-1px)] overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -left-28 top-10 h-72 w-72 rounded-full bg-emerald-200/45 blur-3xl dark:bg-emerald-500/20" />
        <div className="absolute right-[-5rem] top-40 h-80 w-80 rounded-full bg-sky-200/55 blur-3xl dark:bg-sky-500/20" />
      </div>

      <section className="relative mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 md:py-14">
        <Card className="border-2 bg-card/85 backdrop-blur">
          <CardHeader className="space-y-3">
            <div className="inline-flex w-fit items-center rounded-full border border-emerald-600/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              Bulbul Studio Notebook
            </div>
            <CardTitle className="font-['Anek_Devanagari'] text-3xl leading-tight md:text-5xl">
              Create audio stories with character voices using the Bulbul voice agent by Sarvam AI
            </CardTitle>
            <CardDescription className="max-w-3xl text-sm md:text-base">
              Think of this as a Jupyter-style notebook for voice storytelling: ideate, generate dialogues, audition multiple characters, and ship production-ready audio.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateStory} className="space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="story-language" className="text-xs font-medium text-foreground">
                  Story language
                </label>
                <select
                  id="story-language"
                  value={languageCode}
                  onChange={(event) => setLanguageCode(event.target.value as SupportedLanguageCode)}
                  className="h-9 rounded-md border border-input bg-background px-2 text-xs text-foreground"
                >
                  {LANGUAGE_SUPPORT.map((language) => (
                    <option key={language.code} value={language.code}>
                      {language.label}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-muted-foreground">
                  Type in English letters to transliterate into {selectedLanguageLabel} when available.
                </p>
              </div>

              <div className="relative">
                <ReactTransliterate
                  key={languageCode}
                  lang={transliterationLang ?? undefined}
                  enabled={Boolean(transliterationLang)}
                  containerStyles={{ width: '100%' }}
                  activeItemStyles={{
                    backgroundColor: 'var(--muted)',
                    border: '1px solid var(--border)',
                    borderRadius: '10px',
                    color: 'var(--foreground)',
                  }}
                  value={prompt}
                  onChangeText={setPrompt}
                  renderComponent={(props) => (
                    <Input
                      {...props}
                      placeholder={`Write your ${selectedLanguageLabel} story prompt. Example: A sci-fi bedtime tale with three playful characters.`}
                      className="h-12 rounded-full border-2 bg-background/80 pl-5 pr-32 text-sm"
                    />
                  )}
                />
                <Button type="submit" className="absolute right-1.5 top-1.5 rounded-full px-5" disabled={creating}>
                  {creating ? 'Creating...' : 'Create'}
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                {starterPrompts.map((item) => (
                  <button
                    key={`${item.languageCode}-${item.prompt}`}
                    type="button"
                    className="rounded-full border border-border bg-muted/40 px-3 py-1 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    onClick={() => {
                      setLanguageCode(item.languageCode);
                      setPrompt(item.prompt);
                    }}
                  >
                    {languageLabelByCode.get(item.languageCode)}: {item.prompt}
                  </button>
                ))}
              </div>

              {error ? <p className="text-xs text-destructive">{error}</p> : null}
              <p className="text-xs text-muted-foreground">
                {hasUser
                  ? 'You are signed in. Creating a story opens your workspace instantly.'
                  : 'If you are not signed in, you can still generate a story link and sign in when prompted.'}
              </p>
            </form>
          </CardContent>
        </Card>

        {hasUser ? (
          <Card className="border border-border/80 bg-card/80 backdrop-blur">
            <CardHeader className="space-y-2 pb-3">
              <CardTitle className="text-xl">Your stories</CardTitle>
              <CardDescription>Stories created with your account.</CardDescription>
            </CardHeader>
            <CardContent>
              {storiesLoading ? <p className="text-sm text-muted-foreground">Loading your stories...</p> : null}
              {storiesError ? <p className="text-sm text-destructive">{storiesError}</p> : null}
              {!storiesLoading && !storiesError ? (
                stories.length ? (
                  <div className="space-y-2">
                    {stories.map((story) => (
                      <Link
                        key={story.id}
                        to="/stories/$id"
                        params={{ id: story.id }}
                        className="block rounded-lg border border-border bg-background/70 p-3 transition-colors hover:bg-muted/40"
                      >
                        <p className="truncate text-sm font-medium">{story.prompt}</p>
                        <p className="mt-1 text-xs text-muted-foreground">Created {formatStoryDate(story.createdAt)}</p>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No stories yet. Create your first one above.</p>
                )
              ) : null}
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-4 md:grid-cols-3">
          {onboardingSteps.map((step) => (
            <Card key={step.title} className="border border-border/80 bg-card/80 backdrop-blur">
              <CardHeader className="space-y-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-border bg-muted/70">
                  <step.icon className="size-5" />
                </div>
                <CardTitle className="text-lg">{step.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm text-muted-foreground">{step.description}</p>
              </CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-xl">
              <WandSparkles className="size-5" />
              Built for long-form voice storytelling
            </CardTitle>
            <CardDescription>Plan, generate, and refine stories in one place.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-sm text-muted-foreground">
            <p>Use character-specific voices, record live segments, blend sound effects, and keep all outputs in local or cloud storage.</p>
            <Separator />
            <p>Once your story workspace opens, continue iterating in your notebook timeline and export polished audio episodes.</p>
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
