'use client';

import * as React from 'react';
import { Link, useLocation } from '@tanstack/react-router';
import { AudioLines, BookOpenText, Clock, Command, Library, Plus, Search, Settings, Upload } from 'lucide-react';

import { NavUser } from '~/components/nav-user';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from '~/components/ui/sidebar';
import type { StorageMode } from '~/db/schema';
import { LANGUAGE_SUPPORT } from '~/data/voices';
import { listAudioOutputs, toObjectUrl, type LocalAudioOutput } from '~/lib/local-audio/indexeddb';
import { authClient } from '~/lib/auth-client';
import { cn } from '~/lib/utils';

const data = {
  navMain: [
    { title: 'Your Media', icon: AudioLines },
    { title: 'Stories', icon: BookOpenText, route: '/stories' },
    { title: 'Generated Audio', icon: Library, route: '/audio' },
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

function formatDuration(durationMs: number | null): string {
  if (!durationMs || durationMs < 0) {
    return 'Unknown duration';
  }

  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

const languageLabelByCode = new Map(LANGUAGE_SUPPORT.map((language) => [language.code, language.label]));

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
  storyId: string | null;
  text: string | null;
  languageCode: string | null;
  characterId: string | null;
  characterName: string | null;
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
  storyId?: string | null;
}

type AudioSourceFilter = 'all' | 'generated' | 'recorded';
type StorageFilter = 'all' | 'local' | 'cloud';

export function AppSidebar({ onAddMediaToClips, user, storageMode, storyId, ...props }: AppSidebarProps) {
  const location = useLocation();
  const [activeItem, setActiveItem] = React.useState(data.navMain[0]);
  const [mediaItems, setMediaItems] = React.useState<MediaItem[]>([]);
  const [localOutputs, setLocalOutputs] = React.useState<PersistedLocalOutput[]>([]);
  const [cloudAssets, setCloudAssets] = React.useState<CloudAsset[]>([]);
  const [libraryQuery, setLibraryQuery] = React.useState('');
  const [sourceFilter, setSourceFilter] = React.useState<AudioSourceFilter>('all');
  const [storageFilter, setStorageFilter] = React.useState<StorageFilter>('all');
  const [characterFilter, setCharacterFilter] = React.useState('all');
  const [currentStoryOnly, setCurrentStoryOnly] = React.useState(Boolean(storyId));
  const [isDragOver, setIsDragOver] = React.useState(false);
  const [libraryError, setLibraryError] = React.useState<string | null>(null);
  const { setOpen } = useSidebar();
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);
  const mediaItemsRef = React.useRef<MediaItem[]>([]);
  const localOutputUrlsRef = React.useRef<string[]>([]);
  const isIntegrationsRoute = location.pathname.startsWith('/integrations');

  const itemsForActiveTab = data.tabItems[activeItem.title] ?? [];

  React.useEffect(() => {
    setCurrentStoryOnly(Boolean(storyId));
  }, [storyId]);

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

  const characterOptions = React.useMemo(() => {
    const names = new Set<string>();
    localOutputs.forEach((item) => {
      if (item.characterName) names.add(item.characterName);
    });
    cloudAssets.forEach((asset) => {
      if (asset.characterName) names.add(asset.characterName);
    });
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [cloudAssets, localOutputs]);

  const filteredLocalOutputs = React.useMemo(() => {
    const normalizedQuery = libraryQuery.trim().toLowerCase();

    return localOutputs.filter((item) => {
      if (storageFilter === 'cloud') return false;
      if (sourceFilter !== 'all' && item.source !== sourceFilter) return false;
      if (characterFilter !== 'all' && item.characterName !== characterFilter) return false;
      if (currentStoryOnly && storyId && item.storyId !== storyId) return false;

      if (!normalizedQuery) return true;
      return [item.name, item.text, item.characterName, item.languageCode, item.storyId]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedQuery));
    });
  }, [characterFilter, currentStoryOnly, libraryQuery, localOutputs, sourceFilter, storageFilter, storyId]);

  const filteredCloudAssets = React.useMemo(() => {
    const normalizedQuery = libraryQuery.trim().toLowerCase();

    return cloudAssets.filter((asset) => {
      if (storageFilter === 'local') return false;
      if (sourceFilter !== 'all' && asset.source !== sourceFilter) return false;
      if (characterFilter !== 'all' && asset.characterName !== characterFilter) return false;
      if (currentStoryOnly && storyId && asset.storyId !== storyId) return false;

      if (!normalizedQuery) return true;
      return [asset.originalName, asset.text, asset.characterName, asset.languageCode, asset.storyId]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(normalizedQuery));
    });
  }, [characterFilter, cloudAssets, currentStoryOnly, libraryQuery, sourceFilter, storageFilter, storyId]);

  const visibleLibraryCount = filteredLocalOutputs.length + filteredCloudAssets.length;

  return (
    <Sidebar collapsible="icon" className="overflow-hidden *:data-[sidebar=sidebar]:flex-row" {...props}>
      <Sidebar collapsible="none" className="w-[calc(var(--sidebar-width-icon)+1px)]! ">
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
                    {'route' in item ? (
                      <SidebarMenuButton tooltip={{ children: item.title, hidden: false }} asChild isActive={location.pathname === item.route} className="px-2.5 md:px-2">
                        <Link to={item.route as '/audio' | '/stories'}>
                          <item.icon />
                          <span>{item.title}</span>
                        </Link>
                      </SidebarMenuButton>
                    ) : (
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
                    )}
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

      <Sidebar collapsible="none" className="hidden w-[calc(var(--sidebar-width)-var(--sidebar-width-icon)-1px)]! min-w-0 md:flex">
        <SidebarHeader className="gap-3.5  p-4">
          <div className="text-base font-medium text-foreground">{activeItem.title}</div>
        </SidebarHeader>
        <SidebarContent>
          <SidebarGroup className="px-0">
            <SidebarGroupContent>
              {activeItem.title === 'Your Media' ? (
                <div className="space-y-4 p-3">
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
                      'flex w-full flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-5 text-center transition-colors',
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

                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold">Project uploads</h4>
                        <p className="text-xs text-muted-foreground">
                          {mediaItems.length} temporary file{mediaItems.length === 1 ? '' : 's'} in this tab
                        </p>
                      </div>
                    </div>

                    <div className="space-y-3">
                      {mediaItems.map((item) => (
                        <div key={item.id} className="rounded-md border bg-sidebar-accent/30 p-3">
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
                      {mediaItems.length === 0 ? <p className="text-xs text-muted-foreground">No manual uploads in this tab.</p> : null}
                    </div>
                  </div>

                  <div className="rounded-lg border border-border bg-background p-3">
                    <div className="mb-3 flex items-start justify-between gap-2">
                      <div>
                        <h4 className="text-sm font-semibold">Saved audio</h4>
                        <p className="text-xs text-muted-foreground">
                          {visibleLibraryCount} visible clip{visibleLibraryCount === 1 ? '' : 's'}
                        </p>
                      </div>
                      {storyId ? (
                        <label className="shrink-0 whitespace-nowrap flex items-center gap-1.5 text-[11px] text-muted-foreground">
                          <input
                            type="checkbox"
                            checked={currentStoryOnly}
                            onChange={(event) => setCurrentStoryOnly(event.target.checked)}
                            className="size-3"
                          />
                          This story
                        </label>
                      ) : null}
                    </div>

                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
                        <input
                          value={libraryQuery}
                          onChange={(event) => setLibraryQuery(event.target.value)}
                          placeholder="Search text, character, story"
                          className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-2 text-xs"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-2 min-[1120px]:grid-cols-2">
                        <select value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value as AudioSourceFilter)} className="h-8 rounded-md border bg-background px-2 text-xs">
                          <option value="all">All sources</option>
                          <option value="generated">Generated</option>
                          <option value="recorded">Recorded</option>
                        </select>
                        <select value={storageFilter} onChange={(event) => setStorageFilter(event.target.value as StorageFilter)} className="h-8 rounded-md border bg-background px-2 text-xs">
                          <option value="all">Local + cloud</option>
                          <option value="local">Local</option>
                          <option value="cloud">Cloud</option>
                        </select>
                      </div>
                      <select value={characterFilter} onChange={(event) => setCharacterFilter(event.target.value)} className="h-8 w-full rounded-md border bg-background px-2 text-xs">
                        <option value="all">All characters</option>
                        {characterOptions.map((character) => (
                          <option key={character} value={character}>
                            {character}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="mt-3 space-y-2">
                      {visibleLibraryCount === 0 ? <p className="text-xs text-muted-foreground">No saved audio matches these filters.</p> : null}
                      {filteredLocalOutputs.map((item) => (
                        <div key={item.id} className="rounded-md border border-border bg-card p-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold">{item.characterName || item.name}</p>
                              <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted-foreground">{item.text || item.name}</p>
                            </div>
                            <span className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">local</span>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-1 text-[10px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="size-3" />
                              {formatDuration(item.durationMs)}
                            </span>
                            <span>{languageLabelByCode.get(item.languageCode ?? '') ?? item.languageCode ?? 'No language'}</span>
                            <span>{item.source}</span>
                            <span>{formatFileSize(item.bytes)}</span>
                          </div>
                          {item.storyId ? <p className="mt-1 truncate text-[10px] text-muted-foreground">Story: {item.storyId}</p> : null}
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

                      {filteredCloudAssets.map((asset) => (
                        <div key={asset.id} className="rounded-md border border-border bg-card p-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-xs font-semibold">{asset.characterName || asset.originalName}</p>
                              <p className="mt-1 line-clamp-2 text-[11px] leading-4 text-muted-foreground">{asset.text || asset.originalName}</p>
                            </div>
                            <span className="rounded border px-1.5 py-0.5 text-[10px] text-muted-foreground">{asset.provider}</span>
                          </div>
                          <div className="mt-2 grid grid-cols-2 gap-1 text-[10px] text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <Clock className="size-3" />
                              {formatDuration(asset.durationMs)}
                            </span>
                            <span>{languageLabelByCode.get(asset.languageCode ?? '') ?? asset.languageCode ?? 'No language'}</span>
                            <span>{asset.source}</span>
                            <span>{formatFileSize(asset.bytes)}</span>
                          </div>
                          {asset.storyId ? <p className="mt-1 truncate text-[10px] text-muted-foreground">Story: {asset.storyId}</p> : null}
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
