import { z } from 'zod';

import type { StorageProvider } from '~/db/schema';

const CLOUDINARY_SCHEMA = z.object({
  cloudName: z.string().min(1),
  apiKey: z.string().min(1),
  apiSecret: z.string().min(1),
  folder: z.string().min(1).optional(),
});

const R2_SCHEMA = z.object({
  accountId: z.string().min(1),
  bucket: z.string().min(1),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
  publicBaseUrl: z.string().url().optional(),
});

const S3_SCHEMA = z.object({
  region: z.string().min(1),
  bucket: z.string().min(1),
  accessKeyId: z.string().min(1),
  secretAccessKey: z.string().min(1),
  publicBaseUrl: z.string().url().optional(),
});

const AZURE_SCHEMA = z.object({
  accountName: z.string().min(1),
  containerName: z.string().min(1),
  accountKey: z.string().min(1),
});

export const PROVIDER_INPUT_SCHEMAS = {
  cloudinary: CLOUDINARY_SCHEMA,
  r2: R2_SCHEMA,
  s3: S3_SCHEMA,
  azure: AZURE_SCHEMA,
} as const;

export type CloudinaryConfig = z.infer<typeof CLOUDINARY_SCHEMA>;
export type R2Config = z.infer<typeof R2_SCHEMA>;
export type S3Config = z.infer<typeof S3_SCHEMA>;
export type AzureConfig = z.infer<typeof AZURE_SCHEMA>;

export type ProviderConfigMap = {
  cloudinary: CloudinaryConfig;
  r2: R2Config;
  s3: S3Config;
  azure: AzureConfig;
};

export function parseProviderConfig<TProvider extends StorageProvider>(
  provider: TProvider,
  payload: unknown,
): ProviderConfigMap[TProvider] {
  const schema = PROVIDER_INPUT_SCHEMAS[provider];
  const parsed = schema.safeParse(payload);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid ${provider} configuration: ${details}`);
  }

  return parsed.data as ProviderConfigMap[TProvider];
}

export function splitSecretAndPublicConfig<TProvider extends StorageProvider>(provider: TProvider, config: ProviderConfigMap[TProvider]) {
  switch (provider) {
    case 'cloudinary': {
      const value = config as CloudinaryConfig;
      return {
        publicConfig: {
          cloudName: value.cloudName,
          folder: value.folder,
        },
        secretConfig: {
          apiKey: value.apiKey,
          apiSecret: value.apiSecret,
        },
      };
    }
    case 'r2': {
      const value = config as R2Config;
      return {
        publicConfig: {
          accountId: value.accountId,
          bucket: value.bucket,
          publicBaseUrl: value.publicBaseUrl,
        },
        secretConfig: {
          accessKeyId: value.accessKeyId,
          secretAccessKey: value.secretAccessKey,
        },
      };
    }
    case 's3': {
      const value = config as S3Config;
      return {
        publicConfig: {
          region: value.region,
          bucket: value.bucket,
          publicBaseUrl: value.publicBaseUrl,
        },
        secretConfig: {
          accessKeyId: value.accessKeyId,
          secretAccessKey: value.secretAccessKey,
        },
      };
    }
    case 'azure': {
      const value = config as AzureConfig;
      return {
        publicConfig: {
          accountName: value.accountName,
          containerName: value.containerName,
        },
        secretConfig: {
          accountKey: value.accountKey,
        },
      };
    }
  }
}

export function mergeConfigWithSecrets<TProvider extends StorageProvider>(
  provider: TProvider,
  publicConfig: Record<string, unknown>,
  secretConfig: Record<string, unknown>,
): ProviderConfigMap[TProvider] {
  return parseProviderConfig(provider, {
    ...publicConfig,
    ...secretConfig,
  });
}
