import * as crypto from 'crypto';
import { cookies } from 'next/headers';
import { isSupabaseConfigured } from '@/lib/env';

export const ADMIN_SESSION_COOKIE = 'indrayani_admin_session';
export const ADMIN_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

declare global {
  // eslint-disable-next-line no-var
  var __indrayaniAdminRevokedBeforeMs: number | undefined;
}

export interface AdminSessionPayload {
  role: 'admin';
  iat: number;
  exp: number;
}

function getAdminSessionSecret(): string {
  const secret = process.env.ADMIN_SESSION_SECRET || process.env.BUYER_SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production' && isSupabaseConfigured()) {
    throw new Error('BUYER_SESSION_SECRET (or ADMIN_SESSION_SECRET) must be set (min 16 chars) in production');
  }
  return 'dev-only-indrayani-admin-session-secret-change-in-prod';
}

function toBase64Url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function fromBase64Url(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf8');
}

function signData(data: string, secret: string): string {
  return toBase64Url(crypto.createHmac('sha256', secret).update(data).digest());
}

export function setInMemoryAdminRevokedBefore(tsMs: number): void {
  globalThis.__indrayaniAdminRevokedBeforeMs = tsMs;
}

export function getInMemoryAdminRevokedBefore(): number {
  return globalThis.__indrayaniAdminRevokedBeforeMs ?? 0;
}

export function createSignedAdminToken(nowMs = Date.now()): string {
  const payload: AdminSessionPayload = {
    role: 'admin',
    iat: nowMs,
    exp: nowMs + ADMIN_SESSION_TTL_SECONDS * 1000,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const signature = signData(encoded, getAdminSessionSecret());
  return `${encoded}.${signature}`;
}

export function verifySignedAdminToken(
  token: string,
  revokedBeforeMs = getInMemoryAdminRevokedBefore(),
  nowMs = Date.now()
): AdminSessionPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, providedSig] = parts;
  if (!encoded || !providedSig) return null;

  let expectedSig: string;
  try {
    expectedSig = signData(encoded, getAdminSessionSecret());
  } catch {
    return null;
  }

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as AdminSessionPayload;
    if (
      parsed.role !== 'admin' ||
      typeof parsed.iat !== 'number' ||
      typeof parsed.exp !== 'number'
    ) {
      return null;
    }
    if (nowMs >= parsed.exp) return null;
    if (revokedBeforeMs > 0 && parsed.iat < revokedBeforeMs) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function getAdminCookieOptions() {
  return {
    name: ADMIN_SESSION_COOKIE,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: ADMIN_SESSION_TTL_SECONDS,
  };
}

export async function getAdminCookieToken(): Promise<string | null> {
  try {
    const cookieStore = await cookies();
    return cookieStore.get(ADMIN_SESSION_COOKIE)?.value || null;
  } catch {
    return null;
  }
}
