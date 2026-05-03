export const LOCAL_AUDIO_DB_NAME = 'bulbul_studio_media';
export const LOCAL_AUDIO_STORE_NAME = 'audio_outputs';
const LOCAL_AUDIO_DB_VERSION = 2;

export type LocalAudioSource = 'generated' | 'recorded';

export interface LocalAudioOutput {
  id: string;
  source: LocalAudioSource;
  name: string;
  mimeType: string;
  blob: Blob;
  bytes: number;
  durationMs: number | null;
  storyId: string | null;
  text: string | null;
  languageCode: string | null;
  characterId: string | null;
  characterName: string | null;
  createdAt: string;
  meta: Record<string, unknown>;
}

function assertIndexedDbAvailable(): void {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    throw new Error('IndexedDB is not available in this environment.');
  }
}

function openDatabase(): Promise<IDBDatabase> {
  assertIndexedDbAvailable();

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(LOCAL_AUDIO_DB_NAME, LOCAL_AUDIO_DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(LOCAL_AUDIO_STORE_NAME)) {
        const store = db.createObjectStore(LOCAL_AUDIO_STORE_NAME, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
        store.createIndex('source', 'source', { unique: false });
        store.createIndex('storyId', 'storyId', { unique: false });
        store.createIndex('languageCode', 'languageCode', { unique: false });
        store.createIndex('characterId', 'characterId', { unique: false });
      } else {
        const store = request.transaction?.objectStore(LOCAL_AUDIO_STORE_NAME);
        if (store) {
          if (!store.indexNames.contains('source')) store.createIndex('source', 'source', { unique: false });
          if (!store.indexNames.contains('storyId')) store.createIndex('storyId', 'storyId', { unique: false });
          if (!store.indexNames.contains('languageCode')) store.createIndex('languageCode', 'languageCode', { unique: false });
          if (!store.indexNames.contains('characterId')) store.createIndex('characterId', 'characterId', { unique: false });
        }
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, handler: (store: IDBObjectStore) => Promise<T> | T): Promise<T> {
  const db = await openDatabase();

  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(LOCAL_AUDIO_STORE_NAME, mode);
    const store = tx.objectStore(LOCAL_AUDIO_STORE_NAME);

    Promise.resolve(handler(store))
      .then((value) => {
        tx.oncomplete = () => {
          db.close();
          resolve(value);
        };
        tx.onerror = () => {
          db.close();
          reject(tx.error);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      })
      .catch((error) => {
        db.close();
        reject(error);
      });
  });
}

export async function saveAudioOutput(input: {
  id?: string;
  source: LocalAudioSource;
  name: string;
  mimeType: string;
  blob: Blob;
  bytes?: number;
  durationMs?: number | null;
  storyId?: string | null;
  text?: string | null;
  languageCode?: string | null;
  characterId?: string | null;
  characterName?: string | null;
  createdAt?: string;
  meta?: Record<string, unknown>;
}): Promise<LocalAudioOutput> {
  const now = new Date().toISOString();
  const record: LocalAudioOutput = {
    id: input.id ?? `${Date.now()}-${crypto.randomUUID()}`,
    source: input.source,
    name: input.name,
    mimeType: input.mimeType,
    blob: input.blob,
    bytes: input.bytes ?? input.blob.size,
    durationMs: input.durationMs ?? null,
    storyId: input.storyId ?? null,
    text: input.text ?? null,
    languageCode: input.languageCode ?? null,
    characterId: input.characterId ?? null,
    characterName: input.characterName ?? null,
    createdAt: input.createdAt ?? now,
    meta: input.meta ?? {},
  };

  await withStore('readwrite', async (store) => {
    await new Promise<void>((resolve, reject) => {
      const request = store.put(record);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });

  return record;
}

export async function listAudioOutputs(): Promise<LocalAudioOutput[]> {
  return withStore('readonly', (store) =>
    new Promise<LocalAudioOutput[]>((resolve, reject) => {
      const request = store.getAll();
      request.onsuccess = () => {
        const records = (request.result as LocalAudioOutput[]).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        resolve(records);
      };
      request.onerror = () => reject(request.error);
    }),
  );
}

export async function getAudioOutput(id: string): Promise<LocalAudioOutput | null> {
  return withStore('readonly', (store) =>
    new Promise<LocalAudioOutput | null>((resolve, reject) => {
      const request = store.get(id);
      request.onsuccess = () => resolve((request.result as LocalAudioOutput | undefined) ?? null);
      request.onerror = () => reject(request.error);
    }),
  );
}

export async function deleteAudioOutput(id: string): Promise<void> {
  await withStore('readwrite', async (store) => {
    await new Promise<void>((resolve, reject) => {
      const request = store.delete(id);
      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  });
}

export function toObjectUrl(blob: Blob): string {
  return URL.createObjectURL(blob);
}
