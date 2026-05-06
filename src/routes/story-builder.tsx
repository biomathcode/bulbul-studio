import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import {
  AudioLines,
  BookOpenText,
  Languages,
  Plus,
  Sparkles,
  Trash2,
  UserRoundCog,
  WandSparkles,
} from 'lucide-react';
import { useMemo, useState, type FormEvent } from 'react';

import { Button } from '~/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import { LANGUAGE_SUPPORT, VOICES_DATALIST } from '~/data/voices';
import { authClient } from '~/lib/auth-client';

export const Route = createFileRoute('/story-builder')({
  component: StoryBuilderRoute,
});

type SupportedLanguageCode = (typeof LANGUAGE_SUPPORT)[number]['code'];

interface BuilderCharacter {
  id: string;
  name: string;
  voice: string;
  personality: string;
  languageCode: SupportedLanguageCode;
}

interface CreatedStoryResponse {
  story?: {
    id: string;
  };
  error?: string;
}

const voiceOptions = VOICES_DATALIST.slice(0, 24);
const defaultVoiceNames = ['Aditya', 'Roopa', 'Kabir', 'Neha'];
const builderHighlights = [
  { label: 'Voice-ready cast', icon: UserRoundCog },
  { label: 'Per-character language', icon: Languages },
  { label: 'Screenplay style output', icon: BookOpenText },
  { label: 'Saved directly to stories', icon: Sparkles },
] as const;

function makeCharacter(index: number, languageCode: SupportedLanguageCode): BuilderCharacter {
  const voice = defaultVoiceNames[index] ?? voiceOptions[index % voiceOptions.length]?.name ?? VOICES_DATALIST[0]?.name ?? 'Aditya';

  return {
    id: crypto.randomUUID(),
    name: index === 0 ? 'Narrator' : index === 1 ? 'Customer' : `Character ${index + 1}`,
    voice,
    personality: index === 0 ? 'Clear, confident, and practical.' : 'Curious, specific, and emotionally honest.',
    languageCode,
  };
}

function StoryBuilderRoute() {
  const navigate = useNavigate();
  const sessionState = authClient.useSession();
  const [languageCode, setLanguageCode] = useState<SupportedLanguageCode>(LANGUAGE_SUPPORT[0]?.code ?? 'en-IN');
  const [situation, setSituation] = useState(
    'A small business founder explains a new voice-story product to a busy parent who wants educational, regional-language audio for children.',
  );
  const [characters, setCharacters] = useState<BuilderCharacter[]>([
    makeCharacter(0, LANGUAGE_SUPPORT[0]?.code ?? 'en-IN'),
    makeCharacter(1, LANGUAGE_SUPPORT[0]?.code ?? 'en-IN'),
  ]);
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasUser = Boolean((sessionState.data as { user?: { id?: string } } | null)?.user?.id);
  const selectedLanguageLabel = useMemo(
    () => LANGUAGE_SUPPORT.find((language) => language.code === languageCode)?.label ?? 'English',
    [languageCode],
  );

  const updateCharacter = (id: string, updates: Partial<BuilderCharacter>) => {
    setCharacters((current) => current.map((character) => (character.id === id ? { ...character, ...updates } : character)));
  };

  const addCharacter = () => {
    setCharacters((current) => {
      if (current.length >= 6) {
        return current;
      }

      return [...current, makeCharacter(current.length, languageCode)];
    });
  };

  const removeCharacter = (id: string) => {
    setCharacters((current) => (current.length <= 1 ? current : current.filter((character) => character.id !== id)));
  };

  const handleCreateStory = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const prompt = situation.trim();
    const cleanCharacters = characters
      .map((character) => ({
        name: character.name.trim(),
        voice: character.voice,
        personality: character.personality.trim(),
        languageCode: character.languageCode,
      }))
      .filter((character) => character.name);

    if (!prompt) {
      setError('Describe the situation so the AI can write the screenplay.');
      return;
    }

    if (!cleanCharacters.length) {
      setError('Add at least one named character.');
      return;
    }

    setCreating(true);
    setError(null);

    try {
      const response = await fetch('/api/stories', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          prompt,
          languageCode,
          characters: cleanCharacters,
        }),
      });

      const payload = (await response.json()) as CreatedStoryResponse;
      if (!response.ok || !payload.story) {
        throw new Error(payload.error || `Failed to generate screenplay (${response.status})`);
      }

      await navigate({
        to: '/stories/$id',
        params: { id: payload.story.id },
      });
    } catch (err) {
      setError((err as Error).message || 'Failed to generate screenplay.');
    } finally {
      setCreating(false);
    }
  };

  if (sessionState.isPending) {
    return <div className="p-6 text-sm text-muted-foreground">Loading builder...</div>;
  }

  return (
    <main className="min-h-svh bg-background">
      <header className="border-b border-border bg-background/95 backdrop-blur">
        <div className="mx-auto flex min-h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 py-3 md:px-6">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <AudioLines className="size-5" />
            </span>
            <span className="leading-tight">
              <span className="block text-sm font-semibold">Bulbul Studio</span>
              <span className="hidden text-xs text-muted-foreground sm:block">Script builder</span>
            </span>
          </Link>

          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link to="/">Quick create</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/stories">Stories</Link>
            </Button>
          </nav>
        </div>
      </header>

      <section className="border-b border-border bg-muted/25">
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 py-8 md:grid-cols-[0.9fr_1.1fr] md:px-6 md:py-10">
          <div className="flex flex-col justify-center gap-5">
            <div className="inline-flex w-fit items-center gap-2 rounded-md border border-border bg-background px-3 py-1 text-xs font-medium text-foreground">
              <UserRoundCog className="size-3.5 text-primary" />
              Character-led screenplay generation
            </div>
            <div className="space-y-3">
              <h1 className="max-w-3xl text-3xl font-semibold leading-tight sm:text-4xl md:text-5xl">
                Build a richer story from cast, language, and situation.
              </h1>
              <p className="max-w-2xl text-sm leading-6 text-muted-foreground md:text-base">
                Shape the voices and personalities first, then let AI write the screenplay and dialogue into a saved story notebook.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {builderHighlights.map((item) => (
                <div key={item.label} className="flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm">
                  <item.icon className="size-4 text-primary" />
                  <span>{item.label}</span>
                </div>
              ))}
            </div>
          </div>

          <Card className="rounded-lg border-2 bg-card shadow-sm">
            <CardHeader>
              <CardTitle className="text-2xl">Generate from a screenplay brief</CardTitle>
              <CardDescription>
                Choose the cast and situation. The generated script opens in your story workspace.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {!hasUser ? (
                <div className="rounded-md border border-border bg-muted/40 p-4">
                  <p className="text-sm font-medium">Sign in to generate saved stories</p>
                  <p className="mt-1 text-sm leading-6 text-muted-foreground">
                    This builder creates a saved story notebook, so it needs your account workspace.
                  </p>
                  <div className="mt-4 flex gap-2">
                    <Button asChild variant="outline">
                      <Link to="/login">Log in</Link>
                    </Button>
                    <Button asChild>
                      <Link to="/signup">Sign up</Link>
                    </Button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleCreateStory} className="space-y-5">
                  <div className="grid gap-2 sm:grid-cols-[160px_1fr] sm:items-center">
                    <label htmlFor="screenplay-language" className="text-sm font-medium text-foreground">
                      Main language
                    </label>
                    <select
                      id="screenplay-language"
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
                    <label htmlFor="screenplay-situation" className="text-sm font-medium text-foreground">
                      Situation
                    </label>
                    <textarea
                      id="screenplay-situation"
                      value={situation}
                      onChange={(event) => setSituation(event.target.value)}
                      rows={5}
                      placeholder={`Describe the campaign, scene, customer problem, or story setup in ${selectedLanguageLabel}.`}
                      className="min-h-32 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-xs outline-none transition-[color,box-shadow] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
                    />
                  </div>

                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-foreground">Characters</p>
                        <p className="text-xs text-muted-foreground">Add up to 6 voices with their own language and personality.</p>
                      </div>
                      <Button type="button" variant="outline" size="sm" onClick={addCharacter} disabled={characters.length >= 6}>
                        <Plus className="size-4" />
                        Add
                      </Button>
                    </div>

                    <div className="space-y-3">
                      {characters.map((character, index) => (
                        <div key={character.id} className="rounded-lg border border-border bg-background p-3">
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <p className="text-sm font-semibold">Character {index + 1}</p>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => removeCharacter(character.id)}
                              disabled={characters.length <= 1}
                              aria-label={`Remove character ${index + 1}`}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>

                          <div className="grid gap-3 md:grid-cols-2">
                            <div className="space-y-1.5">
                              <label htmlFor={`character-name-${character.id}`} className="text-xs font-medium text-muted-foreground">
                                Name
                              </label>
                              <Input
                                id={`character-name-${character.id}`}
                                value={character.name}
                                onChange={(event) => updateCharacter(character.id, { name: event.target.value })}
                                placeholder="Customer, narrator, founder..."
                              />
                            </div>

                            <div className="space-y-1.5">
                              <label htmlFor={`character-voice-${character.id}`} className="text-xs font-medium text-muted-foreground">
                                Voice
                              </label>
                              <select
                                id={`character-voice-${character.id}`}
                                value={character.voice}
                                onChange={(event) => updateCharacter(character.id, { voice: event.target.value })}
                                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                              >
                                {voiceOptions.map((voice) => (
                                  <option key={voice.name} value={voice.name}>
                                    {voice.name} - {voice.gender}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="space-y-1.5">
                              <label htmlFor={`character-language-${character.id}`} className="text-xs font-medium text-muted-foreground">
                                Language
                              </label>
                              <select
                                id={`character-language-${character.id}`}
                                value={character.languageCode}
                                onChange={(event) => updateCharacter(character.id, { languageCode: event.target.value as SupportedLanguageCode })}
                                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
                              >
                                {LANGUAGE_SUPPORT.map((language) => (
                                  <option key={language.code} value={language.code}>
                                    {language.label}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div className="space-y-1.5">
                              <label htmlFor={`character-personality-${character.id}`} className="text-xs font-medium text-muted-foreground">
                                Personality
                              </label>
                              <Input
                                id={`character-personality-${character.id}`}
                                value={character.personality}
                                onChange={(event) => updateCharacter(character.id, { personality: event.target.value })}
                                placeholder="Practical, witty, cautious..."
                              />
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  {error ? <p className="text-sm text-destructive">{error}</p> : null}

                  <Button type="submit" size="lg" className="w-full" disabled={creating}>
                    <WandSparkles className="size-4" />
                    {creating ? 'Generating screenplay...' : 'Generate story'}
                  </Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </section>
    </main>
  );
}
