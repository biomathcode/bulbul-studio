import { createFileRoute, Link } from '@tanstack/react-router';
import { AudioLines, BookOpenText, Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import { authClient } from '~/lib/auth-client';

export const Route = createFileRoute('/stories/')({
  component: StoriesIndexRoute,
});

interface UserStory {
  id: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
}

function formatStoryDate(input: string) {
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) {
    return 'Unknown date';
  }

  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}

function StoriesIndexRoute() {
  const sessionState = authClient.useSession();
  const [stories, setStories] = useState<UserStory[]>([]);
  const [storiesLoading, setStoriesLoading] = useState(false);
  const [storiesError, setStoriesError] = useState<string | null>(null);
  const [query, setQuery] = useState('');

  const hasUser = Boolean((sessionState.data as { user?: { id?: string } } | null)?.user?.id);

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

  const filteredStories = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    if (!normalizedQuery) {
      return stories;
    }

    return stories.filter((story) => [story.prompt, story.id].some((value) => value.toLowerCase().includes(normalizedQuery)));
  }, [query, stories]);

  if (sessionState.isPending) {
    return <div className="p-6 text-sm text-muted-foreground">Loading stories...</div>;
  }

  if (!hasUser) {
    return (
      <main className="min-h-svh bg-background px-4 py-10">
        <Card className="mx-auto max-w-md rounded-lg">
          <CardHeader className="text-center">
            <CardTitle>Sign in to view stories</CardTitle>
            <CardDescription>Your story workspaces are saved with your account.</CardDescription>
          </CardHeader>
          <CardContent className="flex justify-center gap-2">
            <Button asChild variant="outline">
              <Link to="/login">Log in</Link>
            </Button>
            <Button asChild>
              <Link to="/signup">Sign up</Link>
            </Button>
          </CardContent>
        </Card>
      </main>
    );
  }

  return (
    <main className="min-h-svh bg-background">
      <header className="border-b border-border bg-background">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-4 px-4 md:px-6">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <AudioLines className="size-5" />
            </span>
            <span className="text-sm font-semibold">Bulbul Studio</span>
          </Link>
          <nav className="flex items-center gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link to="/">Create</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/story-builder">Script builder</Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link to="/audio">Audio library</Link>
            </Button>
          </nav>
        </div>
      </header>

      <section className="mx-auto flex w-full max-w-7xl flex-col gap-5 px-4 py-8 md:px-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-primary">Story workspaces</p>
            <h1 className="mt-2 text-3xl font-semibold leading-tight">Your stories</h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
              Reopen saved scripts, voice casts, generated audio, and timeline edits from one place.
            </p>
          </div>
          <Button asChild>
            <Link to="/story-builder">Create with characters</Link>
          </Button>
        </div>

        <Card className="rounded-lg">
          <CardContent className="p-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search stories by prompt or id" className="pl-9" />
            </div>
          </CardContent>
        </Card>

        {storiesLoading ? <p className="text-sm text-muted-foreground">Loading your stories...</p> : null}
        {storiesError ? <p className="text-sm text-destructive">{storiesError}</p> : null}

        {!storiesLoading && !storiesError ? (
          filteredStories.length ? (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredStories.map((story) => (
                <Link
                  key={story.id}
                  to="/stories/$id"
                  params={{ id: story.id }}
                  className="rounded-lg border border-border bg-card p-4 transition-colors hover:bg-muted/40"
                >
                  <div className="mb-3 flex items-center gap-2">
                    <span className="flex size-9 items-center justify-center rounded-md border border-border bg-background">
                      <BookOpenText className="size-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{story.prompt}</p>
                      <p className="text-xs text-muted-foreground">Updated {formatStoryDate(story.updatedAt)}</p>
                    </div>
                  </div>
                  <p className="truncate text-xs text-muted-foreground">Story ID: {story.id}</p>
                </Link>
              ))}
            </div>
          ) : (
            <Card className="rounded-lg">
              <CardContent className="p-6 text-center">
                <p className="text-sm text-muted-foreground">
                  {stories.length ? 'No stories match your search.' : 'No stories yet. Create your first story from the home page.'}
                </p>
              </CardContent>
            </Card>
          )
        ) : null}
      </section>
    </main>
  );
}
