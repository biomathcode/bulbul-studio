import type { StorageProviderClient, UploadAudioInput, UploadAudioResult, ValidateCredentialsResult } from '~/server/storage/types';
import { parseProviderConfig } from '~/server/storage/secret-schema';

import { buildAwsSignedHeaders, sha256Hex } from './aws-v4';

function encodeObjectKey(key: string): string {
  return key
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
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
    const config = parseProviderConfig('s3', {
      ...input.publicConfig,
      ...input.secretConfig,
    });

    const url = new URL(`https://${config.bucket}.s3.${config.region}.amazonaws.com/`);
    const payloadHash = sha256Hex('');
    const headers = buildAwsSignedHeaders({
      method: 'GET',
      url,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      region: config.region,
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
      return { valid: false, message: 'Invalid S3 access key or secret key.' };
    }

    return { valid: false, message: `S3 validation failed (${response.status})` };
  } catch (error) {
    return { valid: false, message: (error as Error).message };
  }
}

async function uploadAudio(input: UploadAudioInput): Promise<UploadAudioResult> {
  const config = parseProviderConfig('s3', {
    ...input.publicConfig,
    ...input.secretConfig,
  });

  const encodedKey = encodeObjectKey(input.objectKey);
  const url = new URL(`https://${config.bucket}.s3.${config.region}.amazonaws.com/${encodedKey}`);
  const payloadHash = sha256Hex(input.bytes);

  const headers = buildAwsSignedHeaders({
    method: 'PUT',
    url,
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    region: config.region,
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
    throw new Error(`S3 upload failed (${response.status}): ${errorText || response.statusText}`);
  }

  const defaultUrl = `https://${config.bucket}.s3.${config.region}.amazonaws.com/${encodedKey}`;

  return {
    provider: 's3',
    remoteKey: input.objectKey,
    remoteUrl: toPublicUrl(config.publicBaseUrl, input.objectKey, defaultUrl),
    bytes: input.bytes.length,
    metadata: {
      etag: response.headers.get('etag'),
      bucket: config.bucket,
      region: config.region,
    },
  };
}

export const s3Provider: StorageProviderClient = {
  provider: 's3',
  validateCredentials,
  uploadAudio,
};
