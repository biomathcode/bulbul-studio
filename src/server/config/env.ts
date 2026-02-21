import { z } from 'zod';

const ENV_SCHEMA = z.object({
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  BETTER_AUTH_SECRET: z.string().min(1, 'BETTER_AUTH_SECRET is required'),
  BETTER_AUTH_URL: z.string().min(1, 'BETTER_AUTH_URL is required'),
  SARVAM_API_KEY: z.string().min(1, 'SARVAM_API_KEY is required'),
  APP_ENCRYPTION_KEY_B64: z
    .string()
    .min(1, 'APP_ENCRYPTION_KEY_B64 is required')
    .refine((value) => {
      try {
        return Buffer.from(value, 'base64').length === 32;
      } catch {
        return false;
      }
    }, 'APP_ENCRYPTION_KEY_B64 must decode to 32 bytes'),
});

export type ServerEnv = z.infer<typeof ENV_SCHEMA>;

let cachedEnv: ServerEnv | null = null;

export function getServerEnv(): ServerEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = ENV_SCHEMA.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; ');
    throw new Error(`Invalid server environment: ${details}`);
  }

  cachedEnv = parsed.data;
  return cachedEnv;
}
