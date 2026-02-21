import { createHmac } from 'node:crypto';

import type { StorageProviderClient, UploadAudioInput, UploadAudioResult, ValidateCredentialsResult } from '~/server/storage/types';
import { parseProviderConfig } from '~/server/storage/secret-schema';

const AZURE_STORAGE_VERSION = '2023-11-03';

function getHeader(headers: Record<string, string>, key: string): string {
  const direct = headers[key];
  if (direct !== undefined) {
    return direct;
  }

  const lower = key.toLowerCase();
  const match = Object.entries(headers).find(([name]) => name.toLowerCase() === lower);
  return match?.[1] ?? '';
}

function buildCanonicalizedHeaders(headers: Record<string, string>): string {
  return Object.entries(headers)
    .filter(([name]) => name.toLowerCase().startsWith('x-ms-'))
    .map(([name, value]) => [name.toLowerCase().trim(), value.trim().replace(/\s+/g, ' ')] as const)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, value]) => `${name}:${value}\n`)
    .join('');
}

function buildCanonicalizedResource(accountName: string, url: URL): string {
  const normalizedPath = url.pathname || '/';
  const queryGroups = new Map<string, string[]>();

  for (const [key, value] of url.searchParams.entries()) {
    const normalizedKey = key.toLowerCase();
    const list = queryGroups.get(normalizedKey) ?? [];
    list.push(value);
    queryGroups.set(normalizedKey, list);
  }

  const queryPart = [...queryGroups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, values]) => `\n${key}:${values.sort().join(',')}`)
    .join('');

  return `/${accountName}${normalizedPath}${queryPart}`;
}

function buildSharedKeyAuthorization(input: {
  method: string;
  accountName: string;
  accountKey: string;
  url: URL;
  headers: Record<string, string>;
}): string {
  const contentLength = getHeader(input.headers, 'Content-Length');

  const stringToSign = [
    input.method.toUpperCase(),
    getHeader(input.headers, 'Content-Encoding'),
    getHeader(input.headers, 'Content-Language'),
    input.method.toUpperCase() === 'GET' || input.method.toUpperCase() === 'HEAD' ? '' : contentLength,
    getHeader(input.headers, 'Content-MD5'),
    getHeader(input.headers, 'Content-Type'),
    getHeader(input.headers, 'Date'),
    getHeader(input.headers, 'If-Modified-Since'),
    getHeader(input.headers, 'If-Match'),
    getHeader(input.headers, 'If-None-Match'),
    getHeader(input.headers, 'If-Unmodified-Since'),
    getHeader(input.headers, 'Range'),
    `${buildCanonicalizedHeaders(input.headers)}${buildCanonicalizedResource(input.accountName, input.url)}`,
  ].join('\n');

  const decodedKey = Buffer.from(input.accountKey, 'base64');
  const signature = createHmac('sha256', decodedKey).update(stringToSign, 'utf8').digest('base64');
  return `SharedKey ${input.accountName}:${signature}`;
}

function encodeObjectKey(key: string): string {
  return key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
}

async function validateCredentials(input: {
  publicConfig: Record<string, unknown>;
  secretConfig: Record<string, unknown>;
}): Promise<ValidateCredentialsResult> {
  try {
    const config = parseProviderConfig('azure', {
      ...input.publicConfig,
      ...input.secretConfig,
    });

    const url = new URL(`https://${config.accountName}.blob.core.windows.net/${config.containerName}?restype=container`);
    const headers: Record<string, string> = {
      'x-ms-date': new Date().toUTCString(),
      'x-ms-version': AZURE_STORAGE_VERSION,
    };

    headers.Authorization = buildSharedKeyAuthorization({
      method: 'HEAD',
      accountName: config.accountName,
      accountKey: config.accountKey,
      url,
      headers,
    });

    const response = await fetch(url, {
      method: 'HEAD',
      headers,
    });

    if (response.ok) {
      return { valid: true };
    }

    if (response.status === 404) {
      return { valid: false, message: 'Azure container not found.' };
    }

    return { valid: false, message: `Azure validation failed (${response.status})` };
  } catch (error) {
    return { valid: false, message: (error as Error).message };
  }
}

async function uploadAudio(input: UploadAudioInput): Promise<UploadAudioResult> {
  const config = parseProviderConfig('azure', {
    ...input.publicConfig,
    ...input.secretConfig,
  });

  const encodedKey = encodeObjectKey(input.objectKey);
  const url = new URL(`https://${config.accountName}.blob.core.windows.net/${config.containerName}/${encodedKey}`);
  const headers: Record<string, string> = {
    'Content-Length': String(input.bytes.length),
    'Content-Type': input.mimeType,
    'x-ms-blob-type': 'BlockBlob',
    'x-ms-date': new Date().toUTCString(),
    'x-ms-version': AZURE_STORAGE_VERSION,
  };

  headers.Authorization = buildSharedKeyAuthorization({
    method: 'PUT',
    accountName: config.accountName,
    accountKey: config.accountKey,
    url,
    headers,
  });

  const response = await fetch(url, {
    method: 'PUT',
    headers,
    body: new Uint8Array(input.bytes),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Azure upload failed (${response.status}): ${errorText || response.statusText}`);
  }

  return {
    provider: 'azure',
    remoteKey: input.objectKey,
    remoteUrl: url.toString(),
    bytes: input.bytes.length,
    metadata: {
      etag: response.headers.get('etag'),
      container: config.containerName,
      accountName: config.accountName,
    },
  };
}

export const azureProvider: StorageProviderClient = {
  provider: 'azure',
  validateCredentials,
  uploadAudio,
};
