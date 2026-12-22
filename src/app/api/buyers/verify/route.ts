import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSignedBuyerToken,
  getBuyerCookieOptions,
} from '@/lib/auth/buyer-session';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { timingSafePasswordEqual } from '@/lib/security/password';
import {
  checkRateLimit,
  clearFailedAttempts,
  getClientIp,
  getFailureLockStatus,
  recordFailedAttempt,
} from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import type { BuyerType } from '@/lib/supabase/types';

const verifySchema = z.object({
  buyerId: z.string().uuid('Invalid buyer selection'),
  password: z.string().min(1, 'Please enter the shop access password').max(200),
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;
const GENERIC_BUYER_AUTH_ERROR = 'Incorrect shop access password.';

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`buyer-verify:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many sign-in requests. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  // Buyer sign-in must remain disabled whenever BUYER_SHARED_PASSWORD is unset
  const sharedPassword = process.env.BUYER_SHARED_PASSWORD;
  if (!sharedPassword || sharedPassword.trim().length === 0) {
    return NextResponse.json(
      {
        buyerSignInDisabled: true,
        error: 'Buyer sign-in is currently disabled. Please contact Indrayani Distributor.',
      },
      { status: 503 }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Please choose a shop and enter the password.' },
      { status: 400 }
    );
  }

  const { buyerId, password } = parsed.data;
  const ipBuyerLockKey = `buyer-pw:${ip}:${buyerId}`;
  const ipLockKey = `buyer-pw-ip:${ip}`;

  const memBuyerLock = getFailureLockStatus(ipBuyerLockKey);
  const memIpLock = getFailureLockStatus(ipLockKey);
  if (memBuyerLock.locked || memIpLock.locked) {
    const waitSec = Math.max(memBuyerLock.retryAfterSeconds, memIpLock.retryAfterSeconds);
    const mins = Math.max(1, Math.ceil(waitSec / 60));
    return NextResponse.json(
      { error: `Too many failed attempts. Please try again in ${mins} minute(s).` },
      { status: 429, headers: { 'Retry-After': String(waitSec) } }
    );
  }

  try {
    const useLocal = !isSupabaseConfigured();

    let buyer: {
      id: string;
      name: string;
      type: BuyerType;
      area: string | null;
      city: string | null;
      active: boolean;
    } | null = null;

    if (useLocal) {
      const found = getLocalStore().buyers.find((b) => b.id === buyerId);
      buyer = found || null;
    } else {
      const supabase = createAdminClient();
      // Explicitly NEVER select grade, grade_notes, phone, or email
      const { data, error: buyerErr } = await supabase
        .from('buyers')
        .select('id, name, type, area, city, active')
        .eq('id', buyerId)
        .maybeSingle();

      if (buyerErr) {
        return logAndSanitizeError(
          'api/buyers/verify:query',
          buyerErr,
          'Unable to verify buyer account right now.'
        );
      }
      buyer = data as typeof buyer;
    }

    if (!buyer || !buyer.active) {
      return NextResponse.json({ error: 'Buyer account not found or inactive' }, { status: 404 });
    }

    const now = new Date();
    let attemptRow: { failed_count: number; locked_until: string | null } | null = null;

    if (useLocal) {
      const localAtt = getLocalStore().verificationFailures.get(buyerId);
      if (localAtt) {
        attemptRow = {
          failed_count: localAtt.count,
          locked_until: localAtt.lockedUntil ? new Date(localAtt.lockedUntil).toISOString() : null,
        };
      }
    } else {
      const supabase = createAdminClient();
      const { data } = await supabase
        .from('verification_attempts')
        .select('failed_count, locked_until')
        .eq('buyer_id', buyerId)
        .maybeSingle();
      attemptRow = data;
    }

    if (attemptRow?.locked_until) {
      const lockedUntil = new Date(attemptRow.locked_until);
      if (lockedUntil.getTime() > now.getTime()) {
        const minsLeft = Math.max(1, Math.ceil((lockedUntil.getTime() - now.getTime()) / 60_000));
        return NextResponse.json(
          {
            error: `Account temporarily locked after repeated failed attempts. Try again in ${minsLeft} minute(s).`,
            lockedUntil: lockedUntil.toISOString(),
          },
          { status: 429, headers: { 'Retry-After': String(minsLeft * 60) } }
        );
      }
    }

    const matches = timingSafePasswordEqual(password, sharedPassword);

    if (!matches) {
      const memL1 = recordFailedAttempt(ipBuyerLockKey, MAX_FAILED_ATTEMPTS, LOCK_MINUTES * 60_000, LOCK_MINUTES * 60_000);
      const memL2 = recordFailedAttempt(ipLockKey, 15, LOCK_MINUTES * 60_000, LOCK_MINUTES * 60_000);

      const prevCount =
        attemptRow?.locked_until && new Date(attemptRow.locked_until).getTime() <= now.getTime()
          ? 0
          : attemptRow?.failed_count || 0;
      const nextCount = prevCount + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS || memL1.locked || memL2.locked;
      const lockedUntilMs = shouldLock ? now.getTime() + LOCK_MINUTES * 60_000 : null;
      const lockedUntilIso = lockedUntilMs ? new Date(lockedUntilMs).toISOString() : null;

      if (useLocal) {
        getLocalStore().verificationFailures.set(buyerId, {
          count: nextCount,
          lockedUntil: lockedUntilMs,
        });
      } else {
        const supabase = createAdminClient();
        await supabase.from('verification_attempts').upsert(
          {
            buyer_id: buyerId,
            failed_count: nextCount,
            locked_until: lockedUntilIso,
            last_attempt_at: now.toISOString(),
          },
          { onConflict: 'buyer_id' }
        );
      }

      if (shouldLock) {
        return NextResponse.json(
          {
            error: `Too many failed attempts. Locked for ${LOCK_MINUTES} minutes.`,
            lockedUntil: lockedUntilIso,
          },
          { status: 429, headers: { 'Retry-After': String(LOCK_MINUTES * 60) } }
        );
      }

      return NextResponse.json({ error: GENERIC_BUYER_AUTH_ERROR }, { status: 401 });
    }

    clearFailedAttempts(ipBuyerLockKey);
    clearFailedAttempts(ipLockKey);

    if (useLocal) {
      getLocalStore().verificationFailures.delete(buyerId);
    } else {
      const supabase = createAdminClient();
      await supabase.from('verification_attempts').delete().eq('buyer_id', buyerId);
    }

    const safeBuyer = {
      id: String(buyer.id),
      name: String(buyer.name),
      type: buyer.type as BuyerType,
      area: buyer.area ? String(buyer.area) : null,
      city: buyer.city ? String(buyer.city) : null,
    };

    console.info(`[buyer-auth] Buyer signed in: buyerId=${safeBuyer.id} name="${safeBuyer.name}"`);

    const token = createSignedBuyerToken(safeBuyer);
    const res = NextResponse.json({
      verified: true,
      buyer: {
        buyerId: safeBuyer.id,
        name: safeBuyer.name,
        type: safeBuyer.type,
        area: safeBuyer.area,
        city: safeBuyer.city,
      },
    });
    res.cookies.set(getBuyerCookieOptions().name, token, getBuyerCookieOptions());
    return res;
  } catch (err) {
    return logAndSanitizeError(
      'api/buyers/verify',
      err,
      'Unable to sign in right now. Please try again.'
    );
  }
}
