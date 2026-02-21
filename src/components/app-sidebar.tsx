'use client';

import * as React from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { AudioLines, Command, Mic, Music, Plus, Settings, Sparkles, Upload } from 'lucide-react';

import { NavUser } from '~/components/nav-user';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInput,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '~/components/ui/sidebar';
import type { StorageMode } from '~/db/schema';
import { listAudioOutputs, toObjectUrl, type LocalAudioOutput } from '~/lib/local-audio/indexeddb';
import { authClient } from '~/lib/auth-client';
import { cn } from '~/lib/utils';

const data = {
  navMain: [
    { title: 'Your Media', icon: AudioLines },


  ],
  tabItems: {
    'Your Media': ['Voice Notes', 'Project Uploads', 'Interview Takes'],
    Record: ['Start New Recording', 'Resume Draft Recording', 'Mic Settings'],
    Created: ['AI Narration 01', 'AI Narration 02', 'Ad Voiceover Draft'],
    'Sound Effects': ['Whoosh', 'Door Close', 'Impact Hit', 'Transition Sweep'],
    'Background Score': ['Calm Underscore', 'Cinematic Build', 'Podcast Bed'],
  } as Record<string, string[]>,
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  const kb = bytes / 1024;
  if (kb < 1024) {
    return `${kb.toFixed(1)} KB`;
  }

  return `${(kb / 1024).toFixed(1)} MB`;
}

interface MediaItem {
  id: string;
  file: File;
  objectUrl: string;
}

interface PersistedLocalOutput extends LocalAudioOutput {
  objectUrl: string;
}

interface CloudAsset {
  id: string;
  provider: 'cloudinary' | 'r2' | 's3' | 'azure';
  source: 'generated' | 'recorded';
  remoteKey: string;
  remoteUrl: string;
  mimeType: string;
  bytes: number;
  durationMs: number | null;
  originalName: string;
  createdAt: string;
}

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  onAddMediaToClips?: (file: File) => void;
  user: {
    name: string;
    email: string;
    avatar: string;
  };
  storageMode: StorageMode;
}

export function AppSidebar({ onAddMediaToClips, user, storageMode, ...props }: AppSidebarProps) {
  const location = useLocation();
  const [activeItem, setActiveItem] = React.useState(data.navMain[0]);
  const [mediaItems, setMediaItems] = React.useState<MediaItem[]>([]);
  const [localOutputs, setLocalOutputs] = React.useState<PersistedLocalOutput[]>([]);
  const [cloudAssets, setCloudAssets] = React.useState<CloudAsset[]>([]);
  const [isDragOver, setIsDragOver] = React.useState(false);
  const [libraryError, setLibraryError] = React.useState<string | null>(null);
  const { setOpen } = useSidebar();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const mediaItemsRef = React.useRef<MediaItem[]>([]);
  const localOutputUrlsRef = React.useRef<string[]>([]);
  const isIntegrationsRoute = location.pathname.startsWith('/integrations');

  const itemsForActiveTab = data.tabItems[activeItem.title] ?? [];

  const refreshLocalOutputs = React.useCallback(async () => {
    try {
      const outputs = await listAudioOutputs();
      localOutputUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));

      const next = outputs.map((item) => ({
        ...item,
        objectUrl: toObjectUrl(item.blob),
      }));

      localOutputUrlsRef.current = next.map((item) => item.objectUrl);
      setLocalOutputs(next);
    } catch (error) {
      console.error('Failed to read local outputs:', error);
      setLibraryError((error as Error).message);
    }
  }, []);

  const refreshCloudAssets = React.useCallback(async () => {
    if (storageMode !== 'cloud') {
      setCloudAssets([]);
      return;
    }

    try {
      const response = await fetch('/api/storage/assets');
      if (!response.ok) {
        throw new Error(`Failed to load cloud assets (${response.status})`);
      }

      const data = (await response.json()) as { assets: CloudAsset[] };
      setCloudAssets(data.assets ?? []);
    } catch (error) {
      console.error('Failed to read cloud assets:', error);
      setLibraryError((error as Error).message);
    }
  }, [storageMode]);

  React.useEffect(() => {
    void refreshLocalOutputs();
    void refreshCloudAssets();

    const onOutputsChanged = () => {
      void refreshLocalOutputs();
      void refreshCloudAssets();
    };

    window.addEventListener('bulbul:outputs-changed', onOutputsChanged as EventListener);
    return () => {
      window.removeEventListener('bulbul:outputs-changed', onOutputsChanged as EventListener);
    };
  }, [refreshCloudAssets, refreshLocalOutputs]);

  const addFilesToMedia = React.useCallback((files: File[]) => {
    const audioFiles = files.filter((file) => file.type.startsWith('audio/'));
    if (!audioFiles.length) {
      return;
    }

    setMediaItems((prev) => {
      const nextItems = [...prev];

      for (const file of audioFiles) {
        nextItems.push({
          id: `${Date.now()}-${crypto.randomUUID()}`,
          file,
          objectUrl: URL.createObjectURL(file),
        });
      }

      return nextItems;
    });
  }, []);

  const removeMediaItem = React.useCallback((id: string) => {
    setMediaItems((prev) => {
      const itemToRemove = prev.find((item) => item.id === id);
      if (itemToRemove) {
        URL.revokeObjectURL(itemToRemove.objectUrl);
      }

      return prev.filter((item) => item.id !== id);
    });
  }, []);

  React.useEffect(() => {
    mediaItemsRef.current = mediaItems;
  }, [mediaItems]);

  React.useEffect(() => {
    return () => {
      mediaItemsRef.current.forEach((item) => URL.revokeObjectURL(item.objectUrl));
      localOutputUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  return (
    <Sidebar collapsible="icon" className="overflow-hidden *:data-[sidebar=sidebar]:flex-row" {...props}>
      <Sidebar collapsible="none" className="w-[calc(var(--sidebar-width-icon)+1px)]! border-r">
        <SidebarHeader>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton size="lg" asChild className="md:h-8 md:p-0">
                <Link to="/">
                  <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                    <Command className="size-4" />
                  </div>
                  <div className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">Bulbul Studio</span>
                    <span className="truncate text-xs">Audio Workspace</span>
                  </div>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        </SidebarHeader>

        <SidebarContent>
          <SidebarGroup>
            <SidebarGroupContent className="px-1.5 md:px-0">
              <SidebarMenu>
                {data.navMain.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      tooltip={{ children: item.title, hidden: false }}
                      onClick={() => {
                        setActiveItem(item);
                        setOpen(true);
                      }}
                      isActive={activeItem.title === item.title}
                      className="px-2.5 md:px-2"
                    >
                      <item.icon />
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>

        <SidebarFooter>
          <SidebarMenu>
            <SidebarMenuItem>
              <SidebarMenuButton asChild tooltip={{ children: 'Integrations', hidden: false }} isActive={isIntegrationsRoute}>
                <Link to="/integrations">
                  <Settings />
                  <span>Integrations</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
          <NavUser
            user={user}
            onLogout={() => {
              void (async () => {
                await authClient.signOut();
                window.location.href = '/login';
              })();
            }}
          />
        </SidebarFooter>
      </Sidebar>

      <Sidebar collapsible="none" className="hidden flex-1 md:flex">
        <SidebarHeader className="gap-3.5  p-4">
          <div className="text-base font-medium text-foreground">{activeItem.title}</div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup className="px-0">
            <SidebarGroupContent>
              {activeItem.title === 'Your Media' ? (
                <div className="space-y-4 p-4">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="audio/*"
                    multiple
                    onChange={(event) => {
                      const files = Array.from(event.target.files ?? []);
                      addFilesToMedia(files);
                      event.target.value = '';
                    }}
                    className="hidden"
                  />

                  <button
                    type="button"
                    onDragOver={(event) => {
                      event.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={(event) => {
                      event.preventDefault();
                      setIsDragOver(false);
                      const files = Array.from(event.dataTransfer.files ?? []);
                      addFilesToMedia(files);
                    }}
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      'flex w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors',
                      isDragOver
                        ? 'border-primary bg-primary/10'
                        : 'border-sidebar-border bg-sidebar-accent/40 hover:bg-sidebar-accent',
                    )}
                  >
                    <Upload className="size-5" />
                    <div className="text-sm font-medium">Drag and drop audio files here</div>
                    <div className="text-xs text-muted-foreground">or click to browse from your computer</div>
                  </button>

                  {libraryError ? <p className="text-xs text-destructive">{libraryError}</p> : null}

                  <div className="text-xs text-muted-foreground">
                    Uploaded in this tab: {mediaItems.length} file{mediaItems.length === 1 ? '' : 's'}
                  </div>

                  <div className="space-y-3">
                    {mediaItems.map((item) => (
                      <div key={item.id} className="rounded-xl border bg-sidebar-accent/30 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{item.file.name}</p>
                            <p className="text-xs text-muted-foreground">{formatFileSize(item.file.size)}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => removeMediaItem(item.id)}
                            className="text-xs text-muted-foreground hover:text-foreground"
                          >
                            Remove
                          </button>
                        </div>
                        <audio controls src={item.objectUrl} className="mt-3 w-full" preload="metadata" />
                        {onAddMediaToClips ? (
                          <button
                            type="button"
                            onClick={() => onAddMediaToClips(item.file)}
                            className="mt-3 inline-flex items-center gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs font-medium text-primary transition-colors hover:bg-primary/20"
                          >
                            <Plus className="size-3.5" />
                            Add to Clips
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>


                  <div className="space-y-2">
                    {localOutputs.length === 0 ? <p className="text-xs text-muted-foreground">No generated/recorded outputs yet.</p> : null}
                    {localOutputs.map((item) => (
                      <div key={item.id} className="rounded-md border border-border bg-background p-2">
                        <p className="truncate text-xs font-medium">{item.name}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {item.source} • {formatFileSize(item.bytes)}
                        </p>
                        <audio controls src={item.objectUrl} className="mt-2 w-full" preload="metadata" />
                        {onAddMediaToClips ? (
                          <button
                            type="button"
                            onClick={() => {
                              const file = new File([item.blob], item.name, {
                                type: item.mimeType,
                              });
                              onAddMediaToClips(file);
                            }}
                            className="mt-2 inline-flex items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-[11px] hover:bg-muted"
                          >
                            <Plus className="size-3" /> Add to Clips
                          </button>
                        ) : null}
                      </div>
                    ))}
                  </div>


                  {storageMode === 'cloud' ? (
                    <div className="rounded-xl border bg-card/50 p-3">
                      <div className="mb-2 flex items-center justify-between">
                        <h4 className="text-sm font-medium">Cloud Assets</h4>
                        <span className="text-xs text-muted-foreground">{cloudAssets.length}</span>
                      </div>
                      <div className="space-y-2">
                        {cloudAssets.length === 0 ? <p className="text-xs text-muted-foreground">No cloud assets uploaded yet.</p> : null}
                        {cloudAssets.map((asset) => (
                          <div key={asset.id} className="rounded-md border border-border bg-background p-2">
                            <p className="truncate text-xs font-medium">{asset.originalName}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {asset.provider} • {asset.source} • {formatFileSize(asset.bytes)}
                            </p>
                            <div className="mt-2 flex items-center gap-2">
                              <a
                                href={asset.remoteUrl}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[11px] text-primary underline-offset-2 hover:underline"
                              >
                                Open
                              </a>
                              {onAddMediaToClips ? (
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 rounded-md border border-input bg-background px-2 py-1 text-[11px] hover:bg-muted"
                                  onClick={async () => {
                                    try {
                                      const response = await fetch(asset.remoteUrl);
                                      if (!response.ok) {
                                        throw new Error(`Failed to fetch cloud asset (${response.status})`);
                                      }

                                      const blob = await response.blob();
                                      const file = new File([blob], asset.originalName, {
                                        type: asset.mimeType,
                                      });
                                      onAddMediaToClips(file);
                                    } catch (error) {
                                      console.error('Failed to add cloud asset to clips:', error);
                                      setLibraryError((error as Error).message);
                                    }
                                  }}
                                >
                                  <Plus className="size-3" /> Add to Clips
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : (
                itemsForActiveTab.map((itemLabel) => (
                  <a
                    href="#"
                    key={itemLabel}
                    className="flex items-center border-b p-4 text-sm leading-tight hover:bg-sidebar-accent hover:text-sidebar-accent-foreground last:border-b-0"
                  >
                    {itemLabel}
                  </a>
                ))
              )}
            </SidebarGroupContent>
          </SidebarGroup>
        </SidebarContent>
      </Sidebar>
    </Sidebar>
  );
}
