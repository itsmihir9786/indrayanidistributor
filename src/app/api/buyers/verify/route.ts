import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSignedBuyerToken,
  getBuyerCookieOptions,
} from '@/lib/auth/buyer-session';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getPublicAppSettings } from '@/lib/settings/public';
import { createAdminClient } from '@/lib/supabase/admin';
import type { BuyerType } from '@/lib/supabase/types';

const verifySchema = z.object({
  buyerId: z.string().uuid('Invalid buyer selection'),
  last4: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter the last 4 digits of your registered phone number')
    .optional(),
});

const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

function extractLast4(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return null;
  return digits.slice(-4);
}

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`buyer-verify:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many verification requests. Please wait a minute.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = verifySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid verification payload' },
      { status: 400 }
    );
  }

  const { buyerId, last4 } = parsed.data;
  try {
    const settings = await getPublicAppSettings();
    const useLocal = !isSupabaseConfigured();

    let buyer: {
      id: string;
      name: string;
      type: BuyerType;
      area: string | null;
      city: string | null;
      phone: string | null;
      whatsapp: string | null;
      active: boolean;
    } | null = null;

    if (useLocal) {
      const found = getLocalStore().buyers.find((b) => b.id === buyerId);
      buyer = found || null;
    } else {
      const supabase = createAdminClient();
      // Explicitly NEVER select grade or grade_notes
      const { data, error: buyerErr } = await supabase
        .from('buyers')
        .select('id, name, type, area, city, phone, whatsapp, active')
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

    const safeBuyer = {
      id: String(buyer.id),
      name: String(buyer.name),
      type: buyer.type as BuyerType,
      area: buyer.area ? String(buyer.area) : null,
      city: buyer.city ? String(buyer.city) : null,
    };

    // If admin switched phone verification OFF, issue session directly
    if (!settings.requirePhoneVerification) {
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
            error: `Account temporarily locked after ${MAX_FAILED_ATTEMPTS} failed attempts. Try again in ${minsLeft} minute(s).`,
            lockedUntil: lockedUntil.toISOString(),
          },
          { status: 429 }
        );
      }
    }

    const phoneLast4 = extractLast4(buyer.phone);
    const waLast4 = extractLast4(buyer.whatsapp);

    if (!phoneLast4 && !waLast4) {
      return NextResponse.json(
        {
          noPhoneOnFile: true,
          error:
            'No mobile number is registered for this buyer. Add your number and we will call you back.',
        },
        { status: 422 }
      );
    }

    if (!last4) {
      return NextResponse.json(
        { error: 'Please enter the last 4 digits of your registered phone number.' },
        { status: 400 }
      );
    }

    const matches = last4 === phoneLast4 || last4 === waLast4;

    if (!matches) {
      const prevCount =
        attemptRow?.locked_until && new Date(attemptRow.locked_until).getTime() <= now.getTime()
          ? 0
          : attemptRow?.failed_count || 0;
      const nextCount = prevCount + 1;
      const shouldLock = nextCount >= MAX_FAILED_ATTEMPTS;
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
            error: `Too many failed attempts (${MAX_FAILED_ATTEMPTS}). Locked for ${LOCK_MINUTES} minutes.`,
            lockedUntil: lockedUntilIso,
          },
          { status: 429 }
        );
      }

      const remaining = MAX_FAILED_ATTEMPTS - nextCount;
      return NextResponse.json(
        {
          error: `Incorrect last 4 digits. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining.`,
          remainingAttempts: remaining,
        },
        { status: 401 }
      );
    }

    // Clear prior failed attempts and issue signed httpOnly cookie (12h)
    if (useLocal) {
      getLocalStore().verificationFailures.delete(buyerId);
    } else {
      const supabase = createAdminClient();
      await supabase.from('verification_attempts').delete().eq('buyer_id', buyerId);
    }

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
      'Unable to verify buyer account right now.'
    );
  }
}
