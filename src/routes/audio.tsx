import { createFileRoute, Link } from '@tanstack/react-router';
import { Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';

import { Button } from '~/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '~/components/ui/card';
import { Input } from '~/components/ui/input';
import { LANGUAGE_SUPPORT } from '~/data/voices';
import { listAudioOutputs, toObjectUrl, type LocalAudioOutput } from '~/lib/local-audio/indexeddb';

export const Route = createFileRoute('/audio')({
  component: GeneratedAudioRoute,
});

interface CloudAsset {
  id: string;
  provider: 'cloudinary' | 'r2' | 's3' | 'azure';
  source: 'generated' | 'recorded';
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

type AudioLibraryItem = {
  id: string;
  storage: 'local' | 'cloud';
  name: string;
  url: string;
  bytes: number;
  durationMs: number | null;
  storyId: string | null;
  text: string | null;
  languageCode: string | null;
  characterId: string | null;
  characterName: string | null;
  createdAt: string;
};

const languageLabelByCode = new Map(LANGUAGE_SUPPORT.map((language) => [language.code, language.label]));

function formatDuration(durationMs: number | null): string {
  if (!durationMs || durationMs < 0) {
    return 'Unknown';
  }

  const totalSeconds = Math.round(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function toLocalItem(output: LocalAudioOutput): AudioLibraryItem {
  return {
    id: output.id,
    storage: 'local',
    name: output.name,
    url: toObjectUrl(output.blob),
    bytes: output.bytes,
    durationMs: output.durationMs,
    storyId: output.storyId,
    text: output.text,
    languageCode: output.languageCode,
    characterId: output.characterId,
    characterName: output.characterName,
    createdAt: output.createdAt,
  };
}

function toCloudItem(asset: CloudAsset): AudioLibraryItem {
  return {
    id: asset.id,
    storage: 'cloud',
    name: asset.originalName,
    url: asset.remoteUrl,
    bytes: asset.bytes,
    durationMs: asset.durationMs,
    storyId: asset.storyId,
    text: asset.text,
    languageCode: asset.languageCode,
    characterId: asset.characterId,
    characterName: asset.characterName,
    createdAt: asset.createdAt,
  };
}

function GeneratedAudioRoute() {
  const [items, setItems] = useState<AudioLibraryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [languageCode, setLanguageCode] = useState('all');
  const [characterName, setCharacterName] = useState('all');
  const [durationBucket, setDurationBucket] = useState('all');
  const [sortOrder, setSortOrder] = useState<'recent' | 'oldest'>('recent');

  useEffect(() => {
    let cancelled = false;
    const objectUrls: string[] = [];

    const loadAudio = async () => {
      setLoading(true);
      setError(null);

      try {
        const localOutputs = (await listAudioOutputs()).filter((output) => output.source === 'generated');
        const localItems = localOutputs.map(toLocalItem);
        objectUrls.push(...localItems.map((item) => item.url));

        let cloudItems: AudioLibraryItem[] = [];
        try {
          const response = await fetch('/api/storage/assets');
          if (response.ok) {
            const payload = (await response.json()) as { assets?: CloudAsset[] };
            cloudItems = (payload.assets ?? []).filter((asset) => asset.source === 'generated').map(toCloudItem);
          }
        } catch (cloudError) {
          console.warn('Cloud audio library unavailable:', cloudError);
        }

        if (!cancelled) {
          setItems([...localItems, ...cloudItems]);
        }
      } catch (loadError) {
        if (!cancelled) {
          setError((loadError as Error).message || 'Failed to load generated audio.');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    void loadAudio();

    return () => {
      cancelled = true;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const characters = useMemo(
    () =>
      Array.from(new Set(items.map((item) => item.characterName).filter((value): value is string => Boolean(value)))).sort((a, b) =>
        a.localeCompare(b),
      ),
    [items],
  );

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return items
      .filter((item) => {
        if (languageCode !== 'all' && item.languageCode !== languageCode) {
          return false;
        }

        if (characterName !== 'all' && item.characterName !== characterName) {
          return false;
        }

        if (durationBucket === 'short' && (item.durationMs ?? Number.POSITIVE_INFINITY) > 15_000) {
          return false;
        }

        if (durationBucket === 'medium' && ((item.durationMs ?? 0) < 15_001 || (item.durationMs ?? 0) > 60_000)) {
          return false;
        }

        if (durationBucket === 'long' && (item.durationMs ?? 0) <= 60_000) {
          return false;
        }

        if (!normalizedQuery) {
          return true;
        }

        return [item.text, item.name, item.storyId, item.characterName, item.languageCode]
          .filter(Boolean)
          .some((value) => String(value).toLowerCase().includes(normalizedQuery));
      })
      .sort((left, right) =>
        sortOrder === 'recent'
          ? right.createdAt.localeCompare(left.createdAt)
          : left.createdAt.localeCompare(right.createdAt),
      );
  }, [characterName, durationBucket, items, languageCode, query, sortOrder]);

  return (
    <main className="min-h-svh bg-background px-4 py-6 md:px-8">
      <div className="mx-auto flex max-w-6xl flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold">Generated Audio</h1>
            <p className="text-sm text-muted-foreground">Search and filter generated voice clips across local and cloud storage.</p>
          </div>
          <Button asChild variant="outline">
            <Link to="/">Back to Studio</Link>
          </Button>
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <SlidersHorizontal className="size-4" />
              Filters
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-3 md:grid-cols-[1.4fr_1fr_1fr_1fr_1fr]">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-2.5 size-4 text-muted-foreground" />
              <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search text, story, character" className="pl-9" />
            </div>
            <select value={languageCode} onChange={(event) => setLanguageCode(event.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
              <option value="all">All languages</option>
              {LANGUAGE_SUPPORT.map((language) => (
                <option key={language.code} value={language.code}>
                  {language.label}
                </option>
              ))}
            </select>
            <select value={characterName} onChange={(event) => setCharacterName(event.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
              <option value="all">All characters</option>
              {characters.map((character) => (
                <option key={character} value={character}>
                  {character}
                </option>
              ))}
            </select>
            <select value={durationBucket} onChange={(event) => setDurationBucket(event.target.value)} className="h-10 rounded-md border bg-background px-3 text-sm">
              <option value="all">Any duration</option>
              <option value="short">Under 15 sec</option>
              <option value="medium">15 sec to 1 min</option>
              <option value="long">Over 1 min</option>
            </select>
            <select value={sortOrder} onChange={(event) => setSortOrder(event.target.value as 'recent' | 'oldest')} className="h-10 rounded-md border bg-background px-3 text-sm">
              <option value="recent">Recent first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </CardContent>
        </Card>

        {loading ? <p className="text-sm text-muted-foreground">Loading generated audio...</p> : null}
        {error ? <p className="text-sm text-destructive">{error}</p> : null}

        <div className="grid gap-3">
          {!loading && filteredItems.length === 0 ? <p className="text-sm text-muted-foreground">No generated clips match these filters.</p> : null}
          {filteredItems.map((item) => (
            <Card key={`${item.storage}-${item.id}`} className="overflow-hidden">
              <CardContent className="grid gap-3 p-4 md:grid-cols-[1fr_320px] md:items-center">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium">{item.characterName || 'Unknown character'}</p>
                    <span className="rounded border px-2 py-0.5 text-[11px] text-muted-foreground">{item.storage}</span>
                    <span className="rounded border px-2 py-0.5 text-[11px] text-muted-foreground">
                      {item.languageCode ? languageLabelByCode.get(item.languageCode) ?? item.languageCode : 'Unknown language'}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 text-sm text-foreground">{item.text || item.name}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {formatDuration(item.durationMs)} • {formatBytes(item.bytes)} • {new Date(item.createdAt).toLocaleString()}
                    {item.storyId ? ` • Story ${item.storyId}` : ''}
                  </p>
                </div>
                <audio controls src={item.url} preload="metadata" className="w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </main>
  );
}
