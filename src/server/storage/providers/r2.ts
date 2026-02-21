import type { StorageProviderClient, UploadAudioInput, UploadAudioResult, ValidateCredentialsResult } from '~/server/storage/types';
import { parseProviderConfig } from '~/server/storage/secret-schema';

import { buildAwsSignedHeaders, sha256Hex } from './aws-v4';

const R2_REGION = 'auto';

function encodeObjectKey(key: string): string {
  return key
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
}

function endpointForAccount(accountId: string): string {
  return `https://${accountId}.r2.cloudflarestorage.com`;
}

function toPublicUrl(baseUrl: string | undefined, objectKey: string, fallback: string): string {
  if (!baseUrl) {
    return fallback;
  }

  return `${baseUrl.replace(/\/$/, '')}/${encodeObjectKey(objectKey)}`;
}

async function validateCredentials(input: {
  publicConfig: Record<string, unknown>;
  secretConfig: Record<string, unknown>;
}): Promise<ValidateCredentialsResult> {
  try {
    const config = parseProviderConfig('r2', {
      ...input.publicConfig,
      ...input.secretConfig,
    });

    const base = endpointForAccount(config.accountId);
    const url = new URL(`${base}/${config.bucket}`);
    const payloadHash = sha256Hex('');

    const headers = buildAwsSignedHeaders({
      method: 'GET',
      url,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      region: R2_REGION,
      service: 's3',
      payloadHash,
    });

    const response = await fetch(url, {
      method: 'GET',
      headers,
    });

    if (response.ok) {
      return { valid: true };
    }

    const body = await response.text();
    if (body.includes('AccessDenied')) {
      return { valid: true, message: 'Credentials valid, but bucket listing is denied.' };
    }

    if (body.includes('InvalidAccessKeyId') || body.includes('SignatureDoesNotMatch')) {
      return { valid: false, message: 'Invalid R2 access key or secret key.' };
    }

    return { valid: false, message: `R2 validation failed (${response.status})` };
  } catch (error) {
    return { valid: false, message: (error as Error).message };
  }
}

async function uploadAudio(input: UploadAudioInput): Promise<UploadAudioResult> {
  const config = parseProviderConfig('r2', {
    ...input.publicConfig,
    ...input.secretConfig,
  });

  const base = endpointForAccount(config.accountId);
  const encodedKey = encodeObjectKey(input.objectKey);
  const url = new URL(`${base}/${config.bucket}/${encodedKey}`);
  const payloadHash = sha256Hex(input.bytes);

  const headers = buildAwsSignedHeaders({
    method: 'PUT',
    url,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: R2_REGION,
    service: 's3',
    payloadHash,
    headers: {
      'content-type': input.mimeType,
      'content-length': String(input.bytes.length),
    },
  });

  const response = await fetch(url, {
    method: 'PUT',
    headers,
    body: new Uint8Array(input.bytes),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`R2 upload failed (${response.status}): ${errorText || response.statusText}`);
  }

  const defaultUrl = `${base}/${config.bucket}/${encodedKey}`;

  return {
    provider: 'r2',
    remoteKey: input.objectKey,
    remoteUrl: toPublicUrl(config.publicBaseUrl, input.objectKey, defaultUrl),
    bytes: input.bytes.length,
    metadata: {
      etag: response.headers.get('etag'),
      bucket: config.bucket,
      accountId: config.accountId,
    },
  };
}

export const r2Provider: StorageProviderClient = {
  provider: 'r2',
  validateCredentials,
  uploadAudio,
};
