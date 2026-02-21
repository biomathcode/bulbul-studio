import { createFileRoute, Link } from '@tanstack/react-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { AppSidebar } from '~/components/app-sidebar';
import { StorageDashboard } from '~/components/storage/StorageDashboard';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '~/components/ui/sidebar';
import type { StorageMode, StorageProvider } from '~/db/schema';
import { authClient } from '~/lib/auth-client';

interface StoragePreferencesResponse {
  mode: StorageMode;
  activeProvider: StorageProvider | null;
}

export const Route = createFileRoute('/integrations')({
  component: IntegrationsRouteComponent,
});

function IntegrationsRouteComponent() {
  const sessionState = authClient.useSession();
  const [storageMode, setStorageMode] = useState<StorageMode>('local');
  const [activeProvider, setActiveProvider] = useState<StorageProvider | null>(null);
  const [preferencesLoading, setPreferencesLoading] = useState(false);
  const [preferencesError, setPreferencesError] = useState<string | null>(null);

  const user = useMemo(() => {
    const data = sessionState.data as { user?: { name?: string; email?: string; image?: string } } | null;
    const sessionUser = data?.user;

    return {
      name: sessionUser?.name || 'User',
      email: sessionUser?.email || 'unknown@example.com',
      avatar: sessionUser?.image || '/favicon.png',
    };
  }, [sessionState.data]);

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

  const persistPreferences = useCallback(async (next: { mode: StorageMode; activeProvider?: StorageProvider | null }) => {
    setPreferencesError(null);

    const response = await fetch('/api/storage/preferences', {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
      },
      body: JSON.stringify(next),
    });

    if (!response.ok) {
      const data = (await response.json()) as { error?: string };
      throw new Error(data.error || `Failed to update storage preferences (${response.status})`);
    }

    const data = (await response.json()) as StoragePreferencesResponse;
    setStorageMode(data.mode ?? next.mode);
    setActiveProvider(data.activeProvider ?? next.activeProvider ?? null);
  }, []);

  useEffect(() => {
    const hasUser = Boolean((sessionState.data as { user?: { id?: string } } | null)?.user?.id);
    if (hasUser) {
      void loadPreferences();
    }
  }, [loadPreferences, sessionState.data]);

  if (sessionState.isPending) {
    return <div className="p-6 text-sm text-muted-foreground">Loading integrations...</div>;
  }

  const hasUser = Boolean((sessionState.data as { user?: { id?: string } } | null)?.user?.id);
  if (!hasUser) {
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-border bg-card p-6 text-center">
        <h2 className="text-lg font-semibold">Sign in required</h2>
        <p className="mt-2 text-sm text-muted-foreground">Please sign in to configure your cloud integrations.</p>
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

  return (
    <SidebarProvider
      style={
        {
          '--sidebar-width': 'calc(var(--spacing) * 80)',
          '--header-height': 'calc(var(--spacing) * 12)',
        } as React.CSSProperties
      }
    >
      <AppSidebar variant="inset" user={user} storageMode={storageMode} />
      <SidebarInset>
        <section className="flex min-w-0 flex-1 flex-col gap-3 rounded-xl border bg-background/85 p-4 backdrop-blur md:p-5">
          <SidebarTrigger className="absolute left-4 top-4" />

          <div className="rounded-lg border border-border bg-card p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Storage Mode</h3>
                <p className="text-xs text-muted-foreground">Local stores in IndexedDB. Cloud auto-uploads generated and recorded audio.</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  className={`rounded-md border px-3 py-1.5 text-xs ${storageMode === 'local' ? 'border-primary bg-primary/10 text-primary' : 'border-input bg-background hover:bg-muted'}`}
                  disabled={preferencesLoading}
                  onClick={() =>
                    void persistPreferences({
                      mode: 'local',
                      activeProvider: null,
                    })
                  }
                >
                  Local
                </button>
                <button
                  type="button"
                  className={`rounded-md border px-3 py-1.5 text-xs ${storageMode === 'cloud' ? 'border-primary bg-primary/10 text-primary' : 'border-input bg-background hover:bg-muted'}`}
                  disabled={preferencesLoading}
                  onClick={() =>
                    void persistPreferences({
                      mode: 'cloud',
                      activeProvider,
                    })
                  }
                >
                  Cloud
                </button>
              </div>
            </div>

            {preferencesError ? <p className="mt-2 text-xs text-destructive">{preferencesError}</p> : null}
            {storageMode === 'cloud' && activeProvider ? (
              <p className="mt-2 text-xs text-muted-foreground">
                Active cloud provider: <span className="font-medium text-foreground">{activeProvider}</span>
              </p>
            ) : null}
          </div>

          <StorageDashboard
            mode={storageMode}
            activeProvider={activeProvider}
            onActiveProviderChange={async (provider) => {
              await persistPreferences({
                mode: 'cloud',
                activeProvider: provider,
              });
            }}
          />
        </section>
      </SidebarInset>
    </SidebarProvider>
  );
}
