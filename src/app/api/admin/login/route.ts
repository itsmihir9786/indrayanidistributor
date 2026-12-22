import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createSignedAdminToken,
  getAdminCookieOptions,
} from '@/lib/auth/admin-session';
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
import { createSupabaseServerClient } from '@/lib/supabase/server';

const loginSchema = z.object({
  email: z.string().trim().email().max(200).optional().or(z.literal('')),
  password: z.string().min(1).max(200),
});

const GENERIC_EMAIL_AUTH_ERROR = 'Incorrect email or password';
const GENERIC_PASSWORD_AUTH_ERROR = 'Incorrect password';

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const ipLimit = checkRateLimit(`admin-login-req:${ip}`, 20, 15 * 60_000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        { error: 'Too many login attempts. Please wait a few minutes and try again.' },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSeconds) } }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      const hasEmail = Boolean(
        body && typeof body === 'object' && 'email' in body && (body as { email?: unknown }).email
      );
      return NextResponse.json(
        { error: hasEmail ? GENERIC_EMAIL_AUTH_ERROR : GENERIC_PASSWORD_AUTH_ERROR },
        { status: 401 }
      );
    }

    const normalizedEmail = (parsed.data.email || '').trim().toLowerCase();
    const lockKey = normalizedEmail
      ? `admin-login-fail:${ip}:${normalizedEmail}`
      : `admin-login-fail-pw:${ip}`;
    const ipLockKey = `admin-login-fail-ip:${ip}`;

    const accountLock = getFailureLockStatus(lockKey);
    const ipLock = getFailureLockStatus(ipLockKey);
    if (accountLock.locked || ipLock.locked) {
      const waitSec = Math.max(accountLock.retryAfterSeconds, ipLock.retryAfterSeconds);
      const mins = Math.max(1, Math.ceil(waitSec / 60));
      return NextResponse.json(
        { error: `Too many failed login attempts. Try again in ${mins} minute(s).` },
        { status: 429, headers: { 'Retry-After': String(waitSec) } }
      );
    }

    // Mode 1: Password-only admin sign-in verified against ADMIN_LOGIN_PASSWORD
    if (!normalizedEmail) {
      const configuredPassword = process.env.ADMIN_LOGIN_PASSWORD;
      if (!configuredPassword || configuredPassword.trim().length === 0) {
        return NextResponse.json(
          { error: 'Admin sign-in is disabled until configured on the server.' },
          { status: 503 }
        );
      }

      if (configuredPassword.length < 12) {
        console.warn(
          '[security] ADMIN_LOGIN_PASSWORD is shorter than 12 characters. Please use a stronger password.'
        );
      }

      const valid = timingSafePasswordEqual(parsed.data.password, configuredPassword);
      if (!valid) {
        const l1 = recordFailedAttempt(lockKey, 5, 15 * 60_000, 15 * 60_000);
        const l2 = recordFailedAttempt(ipLockKey, 10, 15 * 60_000, 15 * 60_000);
        if (l1.locked || l2.locked) {
          return NextResponse.json(
            { error: 'Too many failed login attempts. Locked for 15 minutes.' },
            { status: 429, headers: { 'Retry-After': '900' } }
          );
        }
        return NextResponse.json({ error: GENERIC_PASSWORD_AUTH_ERROR }, { status: 401 });
      }

      clearFailedAttempts(lockKey);
      clearFailedAttempts(ipLockKey);

      const token = createSignedAdminToken();
      const opts = getAdminCookieOptions();
      const res = NextResponse.json({ authenticated: true });
      res.cookies.set(opts.name, token, opts);
      return res;
    }

    // Mode 2: Email + password Supabase Auth sign-in
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password: parsed.data.password,
    });

    if (error || !data.user) {
      const l1 = recordFailedAttempt(lockKey, 5, 15 * 60_000, 15 * 60_000);
      const l2 = recordFailedAttempt(ipLockKey, 10, 15 * 60_000, 15 * 60_000);
      if (l1.locked || l2.locked) {
        return NextResponse.json(
          { error: 'Too many failed login attempts. Locked for 15 minutes.' },
          { status: 429, headers: { 'Retry-After': '900' } }
        );
      }
      return NextResponse.json({ error: GENERIC_EMAIL_AUTH_ERROR }, { status: 401 });
    }

    let isAdmin = data.user.app_metadata?.role === 'admin';
    if (!isAdmin) {
      const adminDb = createAdminClient();
      const { data: adminRow } = await adminDb
        .from('admin_users')
        .select('user_id')
        .eq('user_id', data.user.id)
        .maybeSingle();
      isAdmin = Boolean(adminRow);
    }

    if (!isAdmin) {
      await supabase.auth.signOut();
      recordFailedAttempt(lockKey, 5, 15 * 60_000, 15 * 60_000);
      recordFailedAttempt(ipLockKey, 10, 15 * 60_000, 15 * 60_000);
      return NextResponse.json({ error: GENERIC_EMAIL_AUTH_ERROR }, { status: 401 });
    }

    clearFailedAttempts(lockKey);
    clearFailedAttempts(ipLockKey);

    return NextResponse.json({ authenticated: true });
  } catch (err) {
    return logAndSanitizeError('api/admin/login', err, 'Unable to sign in right now.');
  }
}
