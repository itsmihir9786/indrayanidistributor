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
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().optional().default(465),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  ADMIN_EMAIL: z.string().email().optional(),
  WHATSAPP_PROVIDER: z.enum(['meta', 'twilio']).optional().default('meta'),
  WHATSAPP_TOKEN: z.string().optional(),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional(),
  ADMIN_WHATSAPP_NUMBER: z.string().optional(),
  WHATSAPP_TEMPLATE_NAME: z.string().optional().default('indrayani_new_order_alert'),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_WHATSAPP_FROM: z.string().optional(),
  DEMO_MODE: z.string().optional(),
  DEMO_ALERT_EMAIL: z.string().email().optional().or(z.literal('')),
  DEMO_ALERT_WHATSAPP: z.string().optional(),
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

export function isDemoMode(): boolean {
  if (typeof window !== 'undefined') return false;
  return process.env.DEMO_MODE?.trim().toLowerCase() === 'true';
}
