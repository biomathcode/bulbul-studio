import { randomUUID } from 'node:crypto';

import { and, desc, eq } from 'drizzle-orm';

import {
  cloudAudioAssets,
  type AudioSource,
  type StorageMode,
  type StorageProvider,
  storageIntegrations,
  userStoragePreferences,
} from '~/db/schema';
import { db } from '~/server/db';
import { decryptString, encryptString } from '~/server/security/encryption';
import {
  mergeConfigWithSecrets,
  parseProviderConfig,
  splitSecretAndPublicConfig,
  type ProviderConfigMap,
} from '~/server/storage/secret-schema';
import { getStorageProvider } from '~/server/storage/providers';

export type PersistTarget = 'indexeddb' | 'cloud' | 'indexeddb_fallback';

export interface CloudAssetResponse {
  id: string;
  provider: StorageProvider;
  source: AudioSource;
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
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface PersistAudioResult {
  persistTarget: PersistTarget;
  warning?: string;
  cloudAsset?: CloudAssetResponse;
}

function mimeToExtension(mimeType: string): string {
  if (mimeType.includes('wav')) return 'wav';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
  if (mimeType.includes('aac')) return 'aac';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('webm')) return 'webm';
  return 'bin';
}

function buildObjectKey(params: { userId: string; source: AudioSource; mimeType: string }): string {
  const now = new Date();
  const year = String(now.getUTCFullYear());
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const extension = mimeToExtension(params.mimeType);

  return `users/${params.userId}/${params.source}/${year}/${month}/${randomUUID()}.${extension}`;
}

function toCloudAssetResponse(asset: typeof cloudAudioAssets.$inferSelect): CloudAssetResponse {
  return {
    id: asset.id,
    provider: asset.provider,
    source: asset.source,
    remoteKey: asset.remoteKey,
    remoteUrl: asset.remoteUrl,
    mimeType: asset.mimeType,
    bytes: asset.bytes,
    durationMs: asset.durationMs ?? null,
    originalName: asset.originalName,
    storyId: asset.storyId ?? null,
    text: asset.text ?? null,
    languageCode: asset.languageCode ?? null,
    characterId: asset.characterId ?? null,
    characterName: asset.characterName ?? null,
    metadata: asset.metadataJson ?? {},
    createdAt: asset.createdAt.toISOString(),
  };
}

export async function getOrCreateStoragePreferences(userId: string) {
  const [existing] = await db.select().from(userStoragePreferences).where(eq(userStoragePreferences.userId, userId)).limit(1);

  if (existing) {
    return existing;
  }

  const now = new Date();
  const [created] = await db
    .insert(userStoragePreferences)
    .values({
      userId,
      mode: 'local',
      activeProvider: null,
      createdAt: now,
      updatedAt: now,
    })
    .returning();

  return created;
}

export async function updateStoragePreferences(
  userId: string,
  input: {
    mode: StorageMode;
    activeProvider?: StorageProvider | null;
  },
) {
  const current = await getOrCreateStoragePreferences(userId);
  const nextMode = input.mode;
  const nextProvider = nextMode === 'local' ? null : input.activeProvider ?? current.activeProvider;

  const now = new Date();
  const [updated] = await db
    .insert(userStoragePreferences)
    .values({
      userId,
      mode: nextMode,
      activeProvider: nextProvider,
      createdAt: current.createdAt,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: userStoragePreferences.userId,
      set: {
        mode: nextMode,
        activeProvider: nextProvider,
        updatedAt: now,
      },
    })
    .returning();

  return updated;
}

export async function listUserIntegrations(userId: string) {
  const rows = await db
    .select({
      id: storageIntegrations.id,
      provider: storageIntegrations.provider,
      status: storageIntegrations.status,
      configJson: storageIntegrations.configJson,
      lastValidatedAt: storageIntegrations.lastValidatedAt,
      createdAt: storageIntegrations.createdAt,
      updatedAt: storageIntegrations.updatedAt,
    })
    .from(storageIntegrations)
    .where(eq(storageIntegrations.userId, userId))
    .orderBy(storageIntegrations.provider);

  return rows.map((row) => ({
    id: row.id,
    provider: row.provider,
    status: row.status,
    config: row.configJson,
    hasSecrets: true,
    lastValidatedAt: row.lastValidatedAt ? row.lastValidatedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));
}

export async function upsertUserIntegration<TProvider extends StorageProvider>(
  userId: string,
  provider: TProvider,
  payload: unknown,
) {
  const parsedConfig = parseProviderConfig(provider, payload);
  const split = splitSecretAndPublicConfig(provider, parsedConfig);

  const providerClient = getStorageProvider(provider);
  const validation = await providerClient.validateCredentials({
    publicConfig: split.publicConfig,
    secretConfig: split.secretConfig,
  });

  const status = validation.valid ? 'active' : 'invalid';
  const encryptedPayload = encryptString(JSON.stringify(split.secretConfig));
  const now = new Date();

  const [saved] = await db
    .insert(storageIntegrations)
    .values({
      userId,
      provider,
      status,
      configJson: split.publicConfig,
      encryptedPayload,
      keyVersion: 1,
      lastValidatedAt: now,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: [storageIntegrations.userId, storageIntegrations.provider],
      set: {
        status,
        configJson: split.publicConfig,
        encryptedPayload,
        keyVersion: 1,
        lastValidatedAt: now,
        updatedAt: now,
      },
    })
    .returning();

  return {
    integration: {
      id: saved.id,
      provider: saved.provider,
      status: saved.status,
      config: saved.configJson,
      hasSecrets: true,
      lastValidatedAt: saved.lastValidatedAt ? saved.lastValidatedAt.toISOString() : null,
      updatedAt: saved.updatedAt.toISOString(),
    },
    validation,
  };
}

export async function deleteUserIntegration(userId: string, provider: StorageProvider) {
  await db
    .delete(storageIntegrations)
    .where(and(eq(storageIntegrations.userId, userId), eq(storageIntegrations.provider, provider)));

  const current = await getOrCreateStoragePreferences(userId);
  if (current.activeProvider === provider) {
    await updateStoragePreferences(userId, {
      mode: current.mode,
      activeProvider: null,
    });
  }
}

async function getResolvedCloudConfig(userId: string): Promise<
  | {
      provider: StorageProvider;
      config: ProviderConfigMap[StorageProvider];
    }
  | null
> {
  const preference = await getOrCreateStoragePreferences(userId);
  if (preference.mode === 'local') {
    return null;
  }

  if (!preference.activeProvider) {
    throw new Error('Cloud mode is selected but no active provider is set.');
  }

  const [integration] = await db
    .select()
    .from(storageIntegrations)
    .where(and(eq(storageIntegrations.userId, userId), eq(storageIntegrations.provider, preference.activeProvider)))
    .limit(1);

  if (!integration) {
    throw new Error(`No integration configured for provider: ${preference.activeProvider}`);
  }

  if (integration.status !== 'active') {
    throw new Error(`Integration ${preference.activeProvider} is not active (${integration.status}).`);
  }

  const decrypted = decryptString(integration.encryptedPayload);
  const secretConfig = JSON.parse(decrypted) as Record<string, unknown>;

  const fullConfig = mergeConfigWithSecrets(
    preference.activeProvider,
    integration.configJson as Record<string, unknown>,
    secretConfig,
  );

  return {
    provider: preference.activeProvider,
    config: fullConfig,
  };
}

export async function persistAudioForUser(input: {
  userId: string;
  source: AudioSource;
  mimeType: string;
  bytes: Buffer;
  originalName: string;
  durationMs?: number | null;
  storyId?: string | null;
  text?: string | null;
  languageCode?: string | null;
  characterId?: string | null;
  characterName?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<PersistAudioResult> {
  const preference = await getOrCreateStoragePreferences(input.userId);

  if (preference.mode === 'local') {
    return {
      persistTarget: 'indexeddb',
    };
  }

  try {
    const resolved = await getResolvedCloudConfig(input.userId);
    if (!resolved) {
      return { persistTarget: 'indexeddb' };
    }

    const objectKey = buildObjectKey({
      userId: input.userId,
      source: input.source,
      mimeType: input.mimeType,
    });

    const split = splitSecretAndPublicConfig(resolved.provider, resolved.config as any);
    const providerClient = getStorageProvider(resolved.provider);
    const uploadResult = await providerClient.uploadAudio({
      userId: input.userId,
      source: input.source,
      objectKey,
      mimeType: input.mimeType,
      originalName: input.originalName,
      bytes: input.bytes,
      durationMs: input.durationMs,
      publicConfig: split.publicConfig,
      secretConfig: split.secretConfig,
    });

    const [savedAsset] = await db
      .insert(cloudAudioAssets)
      .values({
        userId: input.userId,
        provider: resolved.provider,
        source: input.source,
        remoteKey: uploadResult.remoteKey,
        remoteUrl: uploadResult.remoteUrl,
        mimeType: input.mimeType,
        bytes: uploadResult.bytes,
        durationMs: input.durationMs ?? null,
        originalName: input.originalName,
        storyId: input.storyId ?? null,
        text: input.text ?? null,
        languageCode: input.languageCode ?? null,
        characterId: input.characterId ?? null,
        characterName: input.characterName ?? null,
        metadataJson: { ...(input.metadata ?? {}), ...(uploadResult.metadata ?? {}) },
      })
      .returning();

    return {
      persistTarget: 'cloud',
      cloudAsset: toCloudAssetResponse(savedAsset),
    };
  } catch (error) {
    return {
      persistTarget: 'indexeddb_fallback',
      warning: (error as Error).message || 'Cloud upload failed. Saved locally instead.',
    };
  }
}

export async function listCloudAssetsForUser(userId: string): Promise<CloudAssetResponse[]> {
  const rows = await db
    .select()
    .from(cloudAudioAssets)
    .where(eq(cloudAudioAssets.userId, userId))
    .orderBy(desc(cloudAudioAssets.createdAt));

  return rows.map(toCloudAssetResponse);
}
