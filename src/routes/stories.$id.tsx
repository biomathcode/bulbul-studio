import { createFileRoute, Link } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import RecorderContainer from '~/components/Container';
import { AppSidebar } from '~/components/app-sidebar';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '~/components/ui/sidebar';
import type { StorageMode, StorageProvider } from '~/db/schema';
import { authClient } from '~/lib/auth-client';
import type { StoryScript } from '~/lib/story-script';
import type { StoryTimeline } from '~/lib/story-timeline';

interface PendingMediaClip {
  id: string;
  file: File;
}

interface StoragePreferencesResponse {
  mode: StorageMode;
  activeProvider: StorageProvider | null;
}

interface StoryDetail {
  id: string;
  prompt: string;
  createdAt: string;
  updatedAt: string;
  script: StoryScript;
  timeline: StoryTimeline;
}

export const Route = createFileRoute('/stories/$id')({
  component: StoryRouteComponent,
});

function StoryRouteComponent() {
  const { id } = Route.useParams();
  const sessionState = authClient.useSession();
  const [pendingMediaClip, setPendingMediaClip] = useState<PendingMediaClip | null>(null);
  const [storageMode, setStorageMode] = useState<StorageMode>('local');
  const [activeProvider, setActiveProvider] = useState<StorageProvider | null>(null);
  const [preferencesLoading, setPreferencesLoading] = useState(false);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);
  const [story, setStory] = useState<StoryDetail | null>(null);
  const [storyLoading, setStoryLoading] = useState(false);
  const [storyError, setStoryError] = useState<string | null>(null);
  const [scriptSaving, setScriptSaving] = useState(false);
  const [scriptSaveError, setScriptSaveError] = useState<string | null>(null);

  const saveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const timelineSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestSaveVersionRef = useRef(0);
  const latestTimelineSaveVersionRef = useRef(0);
  const lastSavedScriptRef = useRef<string | null>(null);
  const lastSavedTimelineRef = useRef<string | null>(null);

  const user = useMemo(() => {
    const data = sessionState.data as { user?: { name?: string; email?: string; image?: string } } | null;
    const sessionUser = data?.user;

    return {
      name: sessionUser?.name || 'User',
      email: sessionUser?.email || 'unknown@example.com',
      avatar: sessionUser?.image || '/favicon.png',
    };
  }, [sessionState.data]);

  const hasUser = Boolean((sessionState.data as { user?: { id?: string } } | null)?.user?.id);

  const loadPreferences = useCallback(async () => {
    setPreferencesLoading(true);
    setPreferencesError(null);

    try {
      const response = await fetch('/api/storage/preferences');
      if (!response.ok) {
        throw new Error(`Failed to load storage preferences (${response.status})`);
      }

      const data = (await response.json()) as StoragePreferencesResponse;
      setStorageMode(data.mode ?? 'local');
      setActiveProvider(data.activeProvider ?? null);
    } catch (error) {
      setPreferencesError((error as Error).message);
    } finally {
      setPreferencesLoading(false);
    }
  }, []);

  const loadStory = useCallback(async () => {
    setStoryLoading(true);
    setStoryError(null);
    setScriptSaveError(null);

    try {
      const response = await fetch(`/api/stories/${encodeURIComponent(id)}`);
      const payload = (await response.json()) as { story?: StoryDetail; error?: string };
      if (!response.ok || !payload.story) {
        throw new Error(payload.error || `Failed to load story (${response.status})`);
      }

      setStory(payload.story);
      lastSavedScriptRef.current = JSON.stringify(payload.story.script);
      lastSavedTimelineRef.current = JSON.stringify(payload.story.timeline);
    } catch (error) {
      setStoryError((error as Error).message);
      setStory(null);
    } finally {
      setStoryLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (hasUser) {
      void loadPreferences();
    }
  }, [hasUser, loadPreferences]);

  useEffect(() => {
    if (hasUser) {
      void loadStory();
      return;
    }

    setStory(null);
    setStoryError(null);
  }, [hasUser, loadStory]);

  useEffect(() => {
    setScriptSaving(false);
    setScriptSaveError(null);
    latestSaveVersionRef.current = 0;
    latestTimelineSaveVersionRef.current = 0;

    if (saveTimeoutRef.current) {
      clearTimeout(saveTimeoutRef.current);
      saveTimeoutRef.current = null;
    }
    if (timelineSaveTimeoutRef.current) {
      clearTimeout(timelineSaveTimeoutRef.current);
      timelineSaveTimeoutRef.current = null;
    }

    return () => {
      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
        saveTimeoutRef.current = null;
      }
      if (timelineSaveTimeoutRef.current) {
        clearTimeout(timelineSaveTimeoutRef.current);
        timelineSaveTimeoutRef.current = null;
      }
    };
  }, [id]);

  const handleStoryScriptChange = useCallback(
    (script: StoryScript) => {
      if (!hasUser) {
        return;
      }

      const serialized = JSON.stringify(script);
      setStory((current) => {
        if (!current) {
          return current;
        }

        const currentSerialized = JSON.stringify(current.script);
        if (currentSerialized === serialized) {
          return current;
        }

        return { ...current, script };
      });

      if (serialized === lastSavedScriptRef.current) {
        return;
      }

      if (timelineSaveTimeoutRef.current) {
        clearTimeout(timelineSaveTimeoutRef.current);
      }

      setScriptSaveError(null);
      const saveVersion = latestTimelineSaveVersionRef.current + 1;
      latestTimelineSaveVersionRef.current = saveVersion;

      timelineSaveTimeoutRef.current = setTimeout(() => {
        void (async () => {
          setScriptSaving(true);

          try {
            const response = await fetch(`/api/stories/${encodeURIComponent(id)}`, {
              method: 'PUT',
              headers: {
                'content-type': 'application/json',
              },
              body: JSON.stringify({ script }),
            });

            const payload = (await response.json()) as { story?: StoryDetail; error?: string };
            if (!response.ok || !payload.story) {
              throw new Error(payload.error || `Failed to save story (${response.status})`);
            }

            if (saveVersion === latestTimelineSaveVersionRef.current) {
              setStory(payload.story);
              lastSavedScriptRef.current = JSON.stringify(payload.story.script);
            }
          } catch (error) {
            if (saveVersion === latestTimelineSaveVersionRef.current) {
              setScriptSaveError((error as Error).message || 'Failed to save story changes.');
            }
          } finally {
            if (saveVersion === latestTimelineSaveVersionRef.current) {
              setScriptSaving(false);
            }
          }
        })();
      }, 700);
    },
    [hasUser, id],
  );

  const handleStoryTimelineChange = useCallback(
    (timeline: StoryTimeline) => {
      if (!hasUser) {
        return;
      }

      const serialized = JSON.stringify(timeline);
      setStory((current) => {
        if (!current) {
          return current;
        }

        const currentSerialized = JSON.stringify(current.timeline);
        if (currentSerialized === serialized) {
          return current;
        }

        return { ...current, timeline };
      });

      if (serialized === lastSavedTimelineRef.current) {
        return;
      }

      if (saveTimeoutRef.current) {
        clearTimeout(saveTimeoutRef.current);
      }

      setScriptSaveError(null);
      const saveVersion = latestSaveVersionRef.current + 1;
      latestSaveVersionRef.current = saveVersion;

      saveTimeoutRef.current = setTimeout(() => {
        void (async () => {
          setScriptSaving(true);

          try {
            const response = await fetch(`/api/stories/${encodeURIComponent(id)}`, {
              method: 'PUT',
              headers: {
                'content-type': 'application/json',
              },
              body: JSON.stringify({ timeline }),
            });

            const payload = (await response.json()) as { story?: StoryDetail; error?: string };
            if (!response.ok || !payload.story) {
              throw new Error(payload.error || `Failed to save timeline (${response.status})`);
            }

            if (saveVersion === latestSaveVersionRef.current) {
              setStory(payload.story);
              lastSavedTimelineRef.current = JSON.stringify(payload.story.timeline);
              lastSavedScriptRef.current = JSON.stringify(payload.story.script);
            }
          } catch (error) {
            if (saveVersion === latestSaveVersionRef.current) {
              setScriptSaveError((error as Error).message || 'Failed to save timeline changes.');
            }
          } finally {
            if (saveVersion === latestSaveVersionRef.current) {
              setScriptSaving(false);
            }
          }
        })();
      }, 700);
    },
    [hasUser, id],
  );

  if (sessionState.isPending) {
    return <div className="p-6 text-sm text-muted-foreground">Loading your workspace...</div>;
  }

  if (!hasUser) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-border bg-card p-6 text-center">
        <h2 className="text-lg font-semibold">Sign in required</h2>
        <p className="mt-2 text-sm text-muted-foreground">Please sign in to open story workspaces and generate audio clips.</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link to="/login" className="rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-muted">
            Login
          </Link>
          <Link to="/signup" className="rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-muted">
            Sign up
          </Link>
        </div>
      </div>
    );
  }

  if (storyLoading && !story) {
    return <div className="p-6 text-sm text-muted-foreground">Loading your story...</div>;
  }

  if (storyError && !story) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-destructive/40 bg-card p-6 text-center">
        <h2 className="text-lg font-semibold">Unable to load story</h2>
        <p className="mt-2 text-sm text-muted-foreground">{storyError}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Link to="/" className="rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-muted">
            Go Home
          </Link>
        </div>
      </div>
    );
  }

  if (!story) {
    return <div className="p-6 text-sm text-muted-foreground">Story not found.</div>;
  }

  return (
    <SidebarProvider
      style={
        {
          '--sidebar-width': '24rem',
          '--header-height': 'calc(var(--spacing) * 12)',
        } as React.CSSProperties
      }
    >
      <StoryWorkspace
        storyId={id}
        story={story}
        user={user}
        pendingMediaClip={pendingMediaClip}
        storageMode={storageMode}
        activeProvider={activeProvider}
        preferencesLoading={preferencesLoading}
        preferencesError={preferencesError}
        scriptSaving={scriptSaving}
        scriptSaveError={scriptSaveError}
        onStoryScriptChange={handleStoryScriptChange}
        onStoryTimelineChange={handleStoryTimelineChange}
        onAddMediaToClips={(file) => {
          setPendingMediaClip({
            id: `${Date.now()}-${crypto.randomUUID()}`,
            file,
          });
        }}
        onPendingMediaClipHandled={(pendingId) => {
          setPendingMediaClip((current) => (current?.id === pendingId ? null : current));
        }}
      />
    </SidebarProvider>
  );
}

interface StoryWorkspaceProps {
  storyId: string;
  story: StoryDetail;
  user: {
    name: string;
    email: string;
    avatar: string;
  };
  pendingMediaClip: PendingMediaClip | null;
  storageMode: StorageMode;
  activeProvider: StorageProvider | null;
  preferencesLoading: boolean;
  preferencesError: string | null;
  scriptSaving: boolean;
  scriptSaveError: string | null;
  onStoryScriptChange: (script: StoryScript) => void;
  onStoryTimelineChange: (timeline: StoryTimeline) => void;
  onAddMediaToClips: (file: File) => void;
  onPendingMediaClipHandled: (id: string) => void;
}

function StoryWorkspace({
  storyId,
  story,
  user,
  pendingMediaClip,
  storageMode,
  activeProvider,
  preferencesLoading,
  preferencesError,
  scriptSaving,
  scriptSaveError,
  onStoryScriptChange,
  onStoryTimelineChange,
  onAddMediaToClips,
  onPendingMediaClipHandled,
}: StoryWorkspaceProps) {
  return (
    <>
      <AppSidebar variant="inset" onAddMediaToClips={onAddMediaToClips} user={user} storageMode={storageMode} storyId={storyId} />
      <SidebarInset className="max-w-full overflow-x-hidden">
        <section className="flex min-w-0 flex-1 flex-col gap-3 rounded-xl bg-background/85 p-3 backdrop-blur md:p-5">
          <div className="rounded-lg border border-border bg-card p-3 shadow-sm md:p-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
              <div className="flex min-w-0 items-start gap-3">
                <SidebarTrigger className="mt-0.5 shrink-0" />
                <div className="min-w-0">
                  <h2 className="text-base font-semibold">Story Notebook</h2>
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground md:line-clamp-1">
                  Prompt: <span className="font-medium text-foreground">{story.prompt}</span>
                  </p>
                {/* <p className="text-xs text-muted-foreground">
                  Story ID: <span className="font-medium text-foreground">{storyId}</span>
                </p> */}

                {preferencesError ? <p className="mt-2 text-xs text-destructive">{preferencesError}</p> : null}
                {scriptSaveError ? <p className="mt-2 text-xs text-destructive">{scriptSaveError}</p> : null}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-10 text-xs text-muted-foreground lg:justify-end lg:pl-0">
                <p>
                  Storage mode: <span className="font-medium text-foreground">{storageMode}</span>
                  {storageMode === 'cloud' && activeProvider ? (
                    <>
                      {' '}
                      | Active provider: <span className="font-medium text-foreground">{activeProvider}</span>
                    </>
                  ) : null}
                  {preferencesLoading ? ' | Syncing preferences...' : null}
                </p>
                <p>
                  Script: <span className="font-medium text-foreground">{scriptSaving ? 'Saving...' : 'Saved'}</span>
                </p>
              </div>

            </div>


          </div>

          <RecorderContainer
            key={storyId}
            storyId={storyId}
            pendingMediaClip={pendingMediaClip}
            onPendingMediaClipHandled={onPendingMediaClipHandled}
            initialStoryScript={story.script}
            initialStoryTimeline={story.timeline}
            onStoryScriptChange={onStoryScriptChange}
            onStoryTimelineChange={onStoryTimelineChange}
          />
        </section>
      </SidebarInset>
    </>
  );
}
