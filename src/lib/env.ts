import { z } from 'zod';
import { getSiteUrl } from './public-env';

export { getSiteUrl };

const publicEnvSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url('NEXT_PUBLIC_SUPABASE_URL must be a valid URL'),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is required'),
  NEXT_PUBLIC_SITE_URL: z.string().url(),
});

const serverEnvSchema = publicEnvSchema.extend({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1, 'SUPABASE_SERVICE_ROLE_KEY is required'),
  SUPABASE_JWKS_URL: z.string().url().optional(),
  BUYER_SESSION_SECRET: z
    .string()
    .min(16, 'BUYER_SESSION_SECRET must be at least 16 characters')
    .optional(),
  ADMIN_SESSION_SECRET: z
    .string()
    .min(16, 'ADMIN_SESSION_SECRET must be at least 16 characters')
    .optional(),
  BUYER_SHARED_PASSWORD: z.string().optional(),
  ADMIN_LOGIN_PASSWORD: z.string().optional(),
  OWNER_WHATSAPP_NUMBER: z.string().optional(),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  WHATSAPP_TEMPLATE_OWNER: z.string().optional().default('order_received_owner'),
  WHATSAPP_TEMPLATE_BUYER: z.string().optional().default('order_placed_buyer'),
});

export type PublicEnv = z.infer<typeof publicEnvSchema>;
export type ServerEnv = z.infer<typeof serverEnvSchema>;

function resolvePublicKey(): string | undefined {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY
  );
}

function resolveServiceKey(): string | undefined {
  return process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
}

export function getPublicEnv(): PublicEnv {
  const parsed = publicEnvSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: resolvePublicKey(),
    NEXT_PUBLIC_SITE_URL: getSiteUrl(),
  });
  if (!parsed.success) {
    throw new Error(`Invalid public environment configuration: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function getServerEnv(): ServerEnv {
  if (typeof window !== 'undefined') {
    throw new Error('getServerEnv() must never be called on the client');
  }
  const parsed = serverEnvSchema.safeParse({
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: resolvePublicKey(),
    NEXT_PUBLIC_SITE_URL: getSiteUrl(),
    SUPABASE_SERVICE_ROLE_KEY: resolveServiceKey(),
  });
  if (!parsed.success) {
    throw new Error(`Invalid server environment configuration: ${parsed.error.message}`);
  }
  return parsed.data;
}

export function isSupabaseConfigured(): boolean {
  return Boolean(
    (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL) &&
      resolvePublicKey() &&
      resolveServiceKey()
  );
}
