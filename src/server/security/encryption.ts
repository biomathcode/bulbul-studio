import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

import { getServerEnv } from '~/server/config/env';

const ALGORITHM = 'aes-256-gcm';
const VERSION = 'v1';

function getKey(): Buffer {
  const env = getServerEnv();
  const key = Buffer.from(env.APP_ENCRYPTION_KEY_B64, 'base64');
  if (key.length !== 32) {
    throw new Error('APP_ENCRYPTION_KEY_B64 must decode to 32 bytes');
  }

  return key;
}

export function encryptString(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${VERSION}.${iv.toString('base64')}.${authTag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptString(payload: string): string {
  const [version, ivB64, tagB64, cipherB64] = payload.split('.');

  if (!version || !ivB64 || !tagB64 || !cipherB64 || version !== VERSION) {
    throw new Error('Invalid encrypted payload format');
  }

  const key = getKey();
  const iv = Buffer.from(ivB64, 'base64');
  const authTag = Buffer.from(tagB64, 'base64');
  const encrypted = Buffer.from(cipherB64, 'base64');

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}
