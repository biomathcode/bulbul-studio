import { boolean, index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import type { StoryScript } from '../lib/story-script';
import type { StoryTimeline } from '../lib/story-timeline';

export const storageModeEnum = pgEnum('storage_mode', ['local', 'cloud']);
export const storageProviderEnum = pgEnum('storage_provider', ['cloudinary', 'r2', 's3', 'azure']);
export const integrationStatusEnum = pgEnum('integration_status', ['active', 'invalid', 'disabled']);
export const audioSourceEnum = pgEnum('audio_source', ['generated', 'recorded']);

export const users = pgTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('emailVerified').notNull().default(false),
  image: text('image'),
  createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp('updatedAt', { withTimezone: true, mode: 'date' }).notNull(),
});

export const sessions = pgTable('session', {
  id: text('id').primaryKey(),
  expiresAt: timestamp('expiresAt', { withTimezone: true, mode: 'date' }).notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }).notNull(),
  updatedAt: timestamp('updatedAt', { withTimezone: true, mode: 'date' }).notNull(),
  ipAddress: text('ipAddress'),
  userAgent: text('userAgent'),
  userId: text('userId')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  activeOrganizationId: text('activeOrganizationId'),
});

export const accounts = pgTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('accountId').notNull(),
    providerId: text('providerId').notNull(),
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    accessToken: text('accessToken'),
    refreshToken: text('refreshToken'),
    idToken: text('idToken'),
    accessTokenExpiresAt: timestamp('accessTokenExpiresAt', { withTimezone: true, mode: 'date' }),
    refreshTokenExpiresAt: timestamp('refreshTokenExpiresAt', { withTimezone: true, mode: 'date' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }).notNull(),
    updatedAt: timestamp('updatedAt', { withTimezone: true, mode: 'date' }).notNull(),
  },
  (table) => [
    uniqueIndex('account_provider_account_unique').on(table.providerId, table.accountId),
    index('account_user_idx').on(table.userId),
  ],
);

export const verifications = pgTable('verification', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expiresAt', { withTimezone: true, mode: 'date' }).notNull(),
  createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }),
  updatedAt: timestamp('updatedAt', { withTimezone: true, mode: 'date' }),
});

export const userStoragePreferences = pgTable(
  'user_storage_preferences',
  {
    userId: text('userId')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    mode: storageModeEnum('mode').notNull().default('local'),
    activeProvider: storageProviderEnum('activeProvider'),
    createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [index('user_storage_preferences_mode_idx').on(table.mode)],
);

export const storageIntegrations = pgTable(
  'storage_integrations',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: storageProviderEnum('provider').notNull(),
    configJson: jsonb('configJson').$type<Record<string, unknown>>().notNull().default({}),
    encryptedPayload: text('encryptedPayload').notNull(),
    keyVersion: integer('keyVersion').notNull().default(1),
    status: integrationStatusEnum('status').notNull().default('active'),
    lastValidatedAt: timestamp('lastValidatedAt', { withTimezone: true, mode: 'date' }),
    createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex('storage_integrations_user_provider_unique').on(table.userId, table.provider),
    index('storage_integrations_user_idx').on(table.userId),
    index('storage_integrations_created_idx').on(table.createdAt),
  ],
);

export const cloudAudioAssets = pgTable(
  'cloud_audio_assets',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    provider: storageProviderEnum('provider').notNull(),
    source: audioSourceEnum('source').notNull(),
    remoteKey: text('remoteKey').notNull(),
    remoteUrl: text('remoteUrl').notNull(),
    mimeType: text('mimeType').notNull(),
    bytes: integer('bytes').notNull(),
    durationMs: integer('durationMs'),
    originalName: text('originalName').notNull(),
    storyId: text('storyId'),
    text: text('text'),
    languageCode: text('languageCode'),
    characterId: text('characterId'),
    characterName: text('characterName'),
    metadataJson: jsonb('metadataJson').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [
    index('cloud_audio_assets_user_idx').on(table.userId),
    index('cloud_audio_assets_created_idx').on(table.createdAt),
    index('cloud_audio_assets_story_idx').on(table.storyId),
    index('cloud_audio_assets_language_idx').on(table.languageCode),
    index('cloud_audio_assets_character_idx').on(table.characterId),
  ],
);

export const stories = pgTable(
  'stories',
  {
    id: text('id').primaryKey(),
    userId: text('userId')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    prompt: text('prompt').notNull(),
    scriptJson: jsonb('scriptJson').$type<StoryScript | null>(),
    timelineJson: jsonb('timelineJson').$type<StoryTimeline | null>(),
    createdAt: timestamp('createdAt', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
    updatedAt: timestamp('updatedAt', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
  },
  (table) => [index('stories_user_idx').on(table.userId), index('stories_created_idx').on(table.createdAt)],
);

export type StorageMode = (typeof storageModeEnum.enumValues)[number];
export type StorageProvider = (typeof storageProviderEnum.enumValues)[number];
export type AudioSource = (typeof audioSourceEnum.enumValues)[number];
