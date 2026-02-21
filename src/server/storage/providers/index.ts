import type { StorageProvider } from '~/db/schema';
import type { StorageProviderClient } from '~/server/storage/types';

import { azureProvider } from './azure';
import { cloudinaryProvider } from './cloudinary';
import { r2Provider } from './r2';
import { s3Provider } from './s3';

const providerMap: Record<StorageProvider, StorageProviderClient> = {
  cloudinary: cloudinaryProvider,
  r2: r2Provider,
  s3: s3Provider,
  azure: azureProvider,
};

export function getStorageProvider(provider: StorageProvider): StorageProviderClient {
  return providerMap[provider];
}
