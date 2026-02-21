import { v2 as cloudinary } from 'cloudinary';

import type { StorageProviderClient, UploadAudioInput, UploadAudioResult, ValidateCredentialsResult } from '~/server/storage/types';
import { parseProviderConfig } from '~/server/storage/secret-schema';

function getConfiguredCloudinary(publicConfig: Record<string, unknown>, secretConfig: Record<string, unknown>) {
  const config = parseProviderConfig('cloudinary', {
    ...publicConfig,
    ...secretConfig,
  });

  cloudinary.config({
    cloud_name: config.cloudName,
    api_key: config.apiKey,
    api_secret: config.apiSecret,
    secure: true,
  });

  return config;
}

async function validateCredentials(input: {
  publicConfig: Record<string, unknown>;
  secretConfig: Record<string, unknown>;
}): Promise<ValidateCredentialsResult> {
  try {
    getConfiguredCloudinary(input.publicConfig, input.secretConfig);
    await cloudinary.api.ping();
    return { valid: true };
  } catch (error) {
    return {
      valid: false,
      message: (error as Error).message || 'Cloudinary validation failed',
    };
  }
}

async function uploadAudio(input: UploadAudioInput): Promise<UploadAudioResult> {
  const config = getConfiguredCloudinary(input.publicConfig, input.secretConfig);
  const dataUri = `data:${input.mimeType};base64,${input.bytes.toString('base64')}`;
  const publicId = config.folder ? `${config.folder}/${input.objectKey}` : input.objectKey;

  const result = await cloudinary.uploader.upload(dataUri, {
    resource_type: 'video',
    public_id: publicId,
    overwrite: true,
  });

  if (!result.secure_url) {
    throw new Error('Cloudinary upload did not return secure_url');
  }

  return {
    provider: 'cloudinary',
    remoteKey: input.objectKey,
    remoteUrl: result.secure_url,
    bytes: Number(result.bytes ?? input.bytes.length),
    metadata: {
      assetId: result.asset_id,
      publicId: result.public_id,
      resourceType: result.resource_type,
      duration: result.duration,
      format: result.format,
    },
  };
}

export const cloudinaryProvider: StorageProviderClient = {
  provider: 'cloudinary',
  validateCredentials,
  uploadAudio,
};
