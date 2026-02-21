import type { AudioSource, StorageProvider } from '~/db/schema';

export interface ValidateCredentialsResult {
  valid: boolean;
  message?: string;
}

export interface UploadAudioInput {
  userId: string;
  source: AudioSource;
  objectKey: string;
  mimeType: string;
  originalName: string;
  bytes: Buffer;
  durationMs?: number | null;
  publicConfig: Record<string, unknown>;
  secretConfig: Record<string, unknown>;
}

export interface UploadAudioResult {
  provider: StorageProvider;
  remoteKey: string;
  remoteUrl: string;
  bytes: number;
  metadata?: Record<string, unknown>;
}

export interface StorageProviderClient {
  provider: StorageProvider;
  validateCredentials(input: {
    publicConfig: Record<string, unknown>;
    secretConfig: Record<string, unknown>;
  }): Promise<ValidateCredentialsResult>;
  uploadAudio(input: UploadAudioInput): Promise<UploadAudioResult>;
}
