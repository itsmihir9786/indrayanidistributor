import * as crypto from 'crypto';
import { cookies } from 'next/headers';
import { isSupabaseConfigured } from '@/lib/env';
import type { BuyerSession, BuyerType } from '@/lib/supabase/types';

export const BUYER_SESSION_COOKIE = 'indrayani_buyer_session';
export const BUYER_SESSION_TTL_SECONDS = 12 * 60 * 60; // 12 hours

function getSessionSecret(): string {
  const secret = process.env.BUYER_SESSION_SECRET;
  if (secret && secret.length >= 16) return secret;
  if (process.env.NODE_ENV === 'production' && isSupabaseConfigured()) {
    throw new Error('BUYER_SESSION_SECRET must be set (min 16 chars) in production');
  }
  // Development / local offline fallback so local dev/tests work cleanly without extra setup
  return 'dev-only-indrayani-session-secret-change-in-prod';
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

/**
 * Signs a strictly sanitized BuyerSession payload (never includes grade, phone, or address).
 */
export function createSignedBuyerToken(
  buyer: {
    id: string;
    name: string;
    type: BuyerType;
    area: string | null;
    city: string | null;
  },
  nowMs = Date.now()
): string {
  const payload: BuyerSession = {
    buyerId: buyer.id,
    name: buyer.name,
    type: buyer.type,
    area: buyer.area,
    city: buyer.city,
    verifiedAt: nowMs,
    exp: nowMs + BUYER_SESSION_TTL_SECONDS * 1000,
  };
  const encoded = toBase64Url(JSON.stringify(payload));
  const signature = signData(encoded, getSessionSecret());
  return `${encoded}.${signature}`;
}

export function verifySignedBuyerToken(token: string | undefined | null, nowMs = Date.now()): BuyerSession | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;

  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;

  const expectedSig = signData(encoded, getSessionSecret());
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(encoded)) as BuyerSession;
    if (!parsed.buyerId || !parsed.name || typeof parsed.exp !== 'number') {
      return null;
    }
    if (parsed.exp <= nowMs) {
      return null;
    }
    // Whitelist strictly safe fields only (defensive against any tampered payload)
    return {
      buyerId: parsed.buyerId,
      name: parsed.name,
      type: parsed.type,
      area: parsed.area ?? null,
      city: parsed.city ?? null,
      verifiedAt: parsed.verifiedAt,
      exp: parsed.exp,
    };
  } catch {
    return null;
  }
}

export async function getBuyerSessionFromCookies(): Promise<BuyerSession | null> {
  const store = await cookies();
  const token = store.get(BUYER_SESSION_COOKIE)?.value;
  return verifySignedBuyerToken(token);
}

export function getBuyerCookieOptions() {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || '';
  return {
    name: BUYER_SESSION_COOKIE,
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production' && isSupabaseConfigured() && siteUrl.startsWith('https://'),
    path: '/',
    maxAge: BUYER_SESSION_TTL_SECONDS,
  };
}
