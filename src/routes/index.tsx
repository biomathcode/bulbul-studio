import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  AudioLines,
  BookOpenText,
  Boxes,
  CalendarClock,
  Headphones,
  Languages,
  Library,
  Mic2,
  PlayCircle,
  Quote,
  ShieldCheck,
  Sparkles,
  UsersRound,
  WandSparkles,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { ReactTransliterate, TriggerKeys, type Language } from 'better-react-transliterate';

import { Button } from '~/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import { LANGUAGE_SUPPORT } from '~/data/voices';
import { authClient } from '~/lib/auth-client';

export const Route = createFileRoute('/')({
  component: Home,
});

const onboardingSteps = [
  {
    title: 'Write one idea',
    description: 'Turn a bedtime thought, classroom prompt, or family memory into a guided story script.',
    icon: BookOpenText,
  },
  {
    title: 'Cast the voices',
    description: 'Assign narrator and character voices so each line is easy for children to follow.',
    icon: Mic2,
  },
  {
    title: 'Shape the episode',
    description: 'Keep generated clips, timeline edits, recordings, and exports together in one workspace.',
    icon: Sparkles,
  },
] as const;

const audienceCards = [
  {
    title: 'For ages 5-8',
    description: 'Short, warm stories with simple characters, repeated phrases, and clear narration.',
    icon: Headphones,
  },
  {
    title: 'For ages 9-12',
    description: 'Longer mysteries, science adventures, myths, and dialogue-led episodes.',
    icon: PlayCircle,
  },
  {
    title: 'For grown-ups',
    description: 'A calm production space for parents, teachers, creators, and family storytellers.',
    icon: UsersRound,
  },
] as const;

const testimonialCards = [
  {
    quote: 'My daughter writes one idea after dinner, and we turn it into a tiny audio play before bedtime.',
    name: 'Anika',
    role: 'Parent of a 7-year-old',
  },
  {
    quote: 'The character voices make reading practice feel like a production. It keeps the quieter kids involved.',
    name: 'Rohan',
    role: 'Primary school teacher',
  },
  {
    quote: 'I can draft in English, choose Tamil, and keep the output organized for the family to listen later.',
    name: 'Meera',
    role: 'Story creator',
  },
] as const;

const comparisonCards = [
  {
    title: 'One workspace instead of scattered files',
    description: 'Traditional recording leaves scripts, takes, exports, and edits in different folders. Bulbul keeps the story, cast, clips, and timeline together.',
    icon: Boxes,
  },
  {
    title: 'Faster casting for every character',
    description: 'Instead of recording each voice manually, assign voices per character and regenerate only the line that needs work.',
    icon: UsersRound,
  },
  {
    title: 'Reusable story history',
    description: 'Old stories reopen with their script, generated audio metadata, and timeline so families and classrooms can build a real library.',
    icon: CalendarClock,
  },
] as const;

const productHighlights = [
  'Multi-character voice casting',
  'Indian language support',
  'Autosaved story and audio timeline',
  'Generated audio library with filters',
] as const;

type SupportedLanguageCode = (typeof LANGUAGE_SUPPORT)[number]['code'];

interface UserStory {
  id: string;
}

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
    prompt: 'A curious child solves a moonlit train mystery with help from a wise station master.',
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

function buildStoryId(prompt: string) {
  const slug = prompt
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30);

  const safeSlug = slug || 'audio-story';
  return `${safeSlug}-${Date.now().toString(36)}-${crypto.randomUUID().slice(0, 6)}`;
}

function Home() {
  const navigate = useNavigate();
  const sessionState = authClient.useSession();
  const [prompt, setPrompt] = useState('');
  const [languageCode, setLanguageCode] = useState<SupportedLanguageCode>(LANGUAGE_SUPPORT[0]?.code ?? 'en-IN');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasUser = Boolean((sessionState.data as { user?: { id?: string } } | null)?.user?.id);
  const transliterationLang = getTransliterationLang(languageCode);
  const selectedLanguageLabel = languageLabelByCode.get(languageCode) ?? 'English';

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
    <main className="min-h-[calc(100svh-1px)] bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 md:px-6">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <AudioLines className="size-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold">Bulbul Studio</span>
              <span className="hidden text-xs text-muted-foreground sm:block">Voice stories for young listeners</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-5 text-sm text-muted-foreground md:flex">
            <a href="#create" className="transition-colors hover:text-foreground">Create</a>
            <Link to="/story-builder" className="transition-colors hover:text-foreground">Script builder</Link>
            <Link to="/stories" className="transition-colors hover:text-foreground">Stories</Link>
            <a href="#families" className="transition-colors hover:text-foreground">Families</a>
            <a href="#workflow" className="transition-colors hover:text-foreground">Workflow</a>
            {hasUser ? (
              <Link to="/audio" className="transition-colors hover:text-foreground">Audio library</Link>
            ) : null}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            {hasUser ? (
              <>
                <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
                  <Link to="/stories">
                    <Library className="size-4" />
                    Stories
                  </Link>
                </Button>
                <Button asChild size="sm">
                  <Link to="/story-builder">Script builder</Link>
                </Button>
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm" className="hidden min-[380px]:inline-flex">
                  <Link to="/login">Log in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link to="/signup">Sign up</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      <section id="create" className="border-b border-border bg-muted/25">
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 md:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)] md:px-6 md:py-12">
          <div className="flex flex-col justify-center gap-5">
            <div className="inline-flex w-fit items-center gap-2 rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground">
              <ShieldCheck className="size-3.5 text-primary" />
              Built for parents, educators, and creators making stories for ages 5-12
            </div>
            <div className="space-y-3">
              <h1 className="max-w-3xl text-3xl font-semibold leading-tight tracking-normal sm:text-4xl md:text-6xl">
                Make a child-friendly audio story in minutes.
              </h1>
              <p className="max-w-2xl text-base leading-7 text-muted-foreground md:text-lg">
                Bulbul Studio turns a story idea into a casted voice notebook with character lines, generated audio, and an editable timeline that stays saved with your project.
              </p>
            </div>

            <div className="grid gap-2 sm:grid-cols-2">
              {productHighlights.map((highlight) => (
                <div key={highlight} className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
                  <WandSparkles className="size-4 text-primary" />
                  <span>{highlight}</span>
                </div>
              ))}
            </div>
          </div>

          <Card className="rounded-lg border-2 bg-card shadow-sm">
            <CardHeader className="space-y-2">
              <CardTitle className="text-2xl">Start a story workspace</CardTitle>
              <CardDescription>
                Pick a language, type a prompt, and open a notebook for script, voices, and timeline editing.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCreateStory} className="space-y-4">
                <div className="grid gap-2 sm:grid-cols-[160px_1fr] sm:items-center">
                  <label htmlFor="story-language" className="text-sm font-medium text-foreground">
                    Story language
                  </label>
                  <select
                    id="story-language"
                    value={languageCode}
                    onChange={(event) => setLanguageCode(event.target.value as SupportedLanguageCode)}
                    className="h-10 rounded-md border border-input bg-background px-3 text-sm text-foreground"
                  >
                    {LANGUAGE_SUPPORT.map((language) => (
                      <option key={language.code} value={language.code}>
                        {language.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-2">
                  <label htmlFor="headline-input" className="text-sm font-medium text-foreground">
                    Story idea
                  </label>
                  <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
                    <ReactTransliterate
                      key={languageCode}
                      id="headline-input"
                      triggerKeys={[
                        TriggerKeys.KEY_SPACE,
                        TriggerKeys.KEY_ENTER,
                        TriggerKeys.KEY_TAB,
                      ]}
                      lang={transliterationLang ?? undefined}
                      enabled={Boolean(transliterationLang)}
                      containerStyles={{ width: '100%' }}
                      activeItemStyles={{
                        backgroundColor: 'var(--muted)',
                        border: '1px solid var(--border)',
                        borderRadius: '8px',
                        color: 'var(--foreground)',
                      }}
                      value={prompt}
                      onChangeText={setPrompt}
                      renderComponent={({ ref, ...props }) => (
                        <Input
                          {...props}
                          ref={ref as React.Ref<HTMLInputElement>}
                          placeholder={`Example: A bedtime mystery in ${selectedLanguageLabel} with two brave friends.`}
                          className="h-11 border-2 bg-background text-sm"
                        />
                      )}
                    />
                    <Button type="submit" className="h-11 px-5" disabled={creating}>
                      {creating ? 'Creating...' : 'Create story'}
                    </Button>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Transliteration is available for supported Indian languages when you type in English letters.
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Need stronger character control? Use the{' '}
                    <Link to="/story-builder" className="font-medium text-primary underline-offset-4 hover:underline">
                      screenplay builder
                    </Link>
                    .
                  </p>
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Try a starter</p>
                  <div className="flex flex-wrap gap-2">
                    {starterPrompts.map((item) => (
                      <button
                        key={`${item.languageCode}-${item.prompt}`}
                        type="button"
                        className="rounded-md border border-border bg-muted/40 px-3 py-1.5 text-left text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        onClick={() => {
                          setLanguageCode(item.languageCode);
                          setPrompt(item.prompt);
                        }}
                      >
                        <span className="font-medium text-foreground">{languageLabelByCode.get(item.languageCode)}</span>: {item.prompt}
                      </button>
                    ))}
                  </div>
                </div>

                {error ? <p className="text-xs text-destructive">{error}</p> : null}
                <p className="text-xs text-muted-foreground">
                  {hasUser
                    ? 'You are signed in. Your story, generated audio, and timeline can autosave to your account.'
                    : 'Create an account to keep stories, generated audio, and timeline edits available later.'}
                </p>
              </form>
            </CardContent>
          </Card>
        </div>
      </section>

      <section className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 md:grid-cols-[0.85fr_1.15fr] md:px-6 md:py-12">
        <div className="space-y-4">
          <div>
            <p className="text-sm font-medium text-primary">A calmer production desk</p>
            <h2 className="mt-2 text-3xl font-semibold leading-tight">Designed like storytelling software, not a toy.</h2>
          </div>
          <p className="text-sm leading-6 text-muted-foreground">
            Children hear the final story. Adults keep control of the script, voice casting, language, clip library, and timeline mix.
          </p>
          <div className="grid gap-2">
            <div className="flex items-start gap-3 rounded-md border border-border p-3">
              <Languages className="mt-0.5 size-4 text-primary" />
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Regional-language friendly.</span> Start in English, Hindi, Bengali, Tamil, Telugu, and more.
              </p>
            </div>
            <div className="flex items-start gap-3 rounded-md border border-border p-3">
              <ShieldCheck className="mt-0.5 size-4 text-primary" />
              <p className="text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Adult-led creation.</span> Keep the workflow suitable for family listening and classroom sharing.
              </p>
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-border bg-card p-4 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Story timeline preview</p>
              <p className="text-xs text-muted-foreground">Characters, generated clips, and saved edits in one place.</p>
            </div>
            <span className="rounded-md border border-border bg-muted px-2 py-1 text-xs text-muted-foreground">Autosaved</span>
          </div>
          <div className="space-y-3">
            {['Narrator', 'Maya', 'Grandpa'].map((track, trackIndex) => (
              <div key={track} className="grid grid-cols-[90px_1fr] items-center gap-3 rounded-md border border-border bg-background p-3">
                <div className="truncate text-xs font-medium">{track}</div>
                <div className="flex h-10 items-center gap-1 overflow-hidden">
                  {Array.from({ length: 18 }).map((_, index) => (
                    <span
                      key={`${track}-${index}`}
                      className="w-2 shrink-0 rounded-sm bg-primary/70"
                      style={{
                        height: `${12 + ((index * 7 + trackIndex * 9) % 26)}px`,
                        opacity: 0.35 + ((index + trackIndex) % 4) * 0.15,
                      }}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="traditional" className="border-y border-border bg-muted/25">
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 md:px-6 md:py-12">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-primary">A better way to produce children&apos;s audio</p>
            <h2 className="mt-2 text-3xl font-semibold leading-tight">Less file juggling, more story building.</h2>
            <p className="mt-3 text-sm leading-6 text-muted-foreground">
              Traditional audio production asks families and teachers to manage scripts, recordings, voices, and exports by hand. Bulbul Studio keeps those pieces connected from the first prompt.
            </p>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            {comparisonCards.map((item) => (
              <Card key={item.title} className="rounded-lg border border-border bg-card">
                <CardHeader className="space-y-3">
                  <div className="flex size-10 items-center justify-center rounded-md border border-border bg-background">
                    <item.icon className="size-5" />
                  </div>
                  <CardTitle className="text-lg">{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className="text-sm leading-6 text-muted-foreground">{item.description}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section id="families">
        <div className="mx-auto grid w-full max-w-7xl gap-4 px-4 py-8 md:grid-cols-3 md:px-6">
          {audienceCards.map((item) => (
            <Card key={item.title} className="rounded-lg border border-border bg-card">
              <CardHeader className="space-y-3">
                <div className="flex size-10 items-center justify-center rounded-md border border-border bg-background">
                  <item.icon className="size-5" />
                </div>
                <CardTitle className="text-lg">{item.title}</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="text-sm leading-6 text-muted-foreground">{item.description}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      <section id="testimonials" className="border-y border-border bg-muted/25">
        <div className="mx-auto w-full max-w-7xl px-4 py-8 md:px-6 md:py-12">
          <div className="mb-5 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="text-sm font-medium text-primary">Loved by early storytellers</p>
              <h2 className="mt-2 text-3xl font-semibold leading-tight">Made for grown-ups creating for children.</h2>
            </div>
            <p className="max-w-sm text-sm leading-6 text-muted-foreground">
              Swipe through notes from parents, educators, and creators using Bulbul as a calmer audio desk.
            </p>
          </div>

          <div className="-mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 md:mx-0 md:grid md:grid-cols-3 md:overflow-visible md:px-0">
            {testimonialCards.map((item) => (
              <Card key={item.name} className="min-w-[82vw] snap-start rounded-lg border border-border bg-card sm:min-w-[420px] md:min-w-0">
                <CardHeader className="space-y-4">
                  <div className="flex size-10 items-center justify-center rounded-md border border-border bg-background">
                    <Quote className="size-5" />
                  </div>
                  <CardDescription className="text-sm leading-6 text-foreground">&ldquo;{item.quote}&rdquo;</CardDescription>
                </CardHeader>
                <CardContent>
                  <p className="text-sm font-semibold">{item.name}</p>
                  <p className="text-xs text-muted-foreground">{item.role}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <section id="workflow" className="mx-auto grid w-full max-w-7xl gap-4 px-4 py-8 md:grid-cols-3 md:px-6 md:py-12">
        {onboardingSteps.map((step) => (
          <Card key={step.title} className="rounded-lg border border-border bg-card">
            <CardHeader className="space-y-2">
              <div className="flex size-10 items-center justify-center rounded-md border border-border bg-muted/70">
                <step.icon className="size-5" />
              </div>
              <CardTitle className="text-lg">{step.title}</CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-sm leading-6 text-muted-foreground">{step.description}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <section className="mx-auto w-full max-w-7xl px-4 pb-10 md:px-6">
        <Card className="rounded-lg border border-border bg-card">
          <CardHeader className="space-y-2">
            <CardTitle className="flex items-center gap-2 text-xl">
              <WandSparkles className="size-5" />
              Build a reusable story library for home or classroom
            </CardTitle>
            <CardDescription>Keep every story workspace, generated clip, character voice, and timeline edit organized in one place.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {hasUser ? (
              <Button asChild>
                <Link to="/stories">Open stories</Link>
              </Button>
            ) : (
              <>
                <Button asChild>
                  <Link to="/signup">Create free account</Link>
                </Button>
                <Button asChild variant="outline">
                  <Link to="/login">Log in</Link>
                </Button>
              </>
            )}
          </CardContent>
        </Card>
      </section>

      <footer className="border-t border-border px-4 py-6 md:px-6">
        <div className="mx-auto flex w-full max-w-7xl flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
          <p>Bulbul Studio | AI audio story notebooks for families and learning spaces.</p>
          <div className="flex items-center gap-4">
            <Link to="/login" className="hover:text-foreground">Log in</Link>
            <Link to="/signup" className="hover:text-foreground">Sign up</Link>
            <Link to="/stories" className="hover:text-foreground">Stories</Link>
          </div>
        </div>
      </footer>
    </main>
  );
}
