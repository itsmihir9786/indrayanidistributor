import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getPublicEnv } from '@/lib/env';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient, getAuthenticatedAdmin } from '@/lib/supabase/server';

const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Current password is required').max(200),
    newPassword: z
      .string()
      .min(12, 'New password must be at least 12 characters long')
      .max(200),
    confirmPassword: z.string().min(1).max(200),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: 'New password and confirmation do not match',
    path: ['confirmPassword'],
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    message: 'New password must be different from the current password',
    path: ['newPassword'],
  });

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ip = getClientIp(request);
  const rl = checkRateLimit(`admin-change-pass:${admin.id}:${ip}`, 10, 15 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many password change attempts. Please wait a few minutes.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = changePasswordSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid password change request.' },
      { status: 400 }
    );
  }

  try {
    const publicEnv = getPublicEnv();
    // Verify current password using a non-persisted isolated auth client
    const verifier = createClient(
      publicEnv.NEXT_PUBLIC_SUPABASE_URL,
      publicEnv.NEXT_PUBLIC_SUPABASE_ANON_KEY,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const { data: verifyData, error: verifyError } = await verifier.auth.signInWithPassword({
      email: admin.email,
      password: parsed.data.currentPassword,
    });

    if (verifyError || !verifyData.user || verifyData.user.id !== admin.id) {
      return NextResponse.json(
        { error: 'Current password is incorrect.' },
        { status: 400 }
      );
    }

    const adminDb = createAdminClient();
    const { error: updateErr } = await adminDb.auth.admin.updateUserById(admin.id, {
      password: parsed.data.newPassword,
    });

    if (updateErr) {
      throw updateErr;
    }

    // Sign the admin out of all other active sessions while keeping current session active
    const serverClient = await createSupabaseServerClient();
    let signedOutOthers = false;
    try {
      const { error: signOutErr } = await serverClient.auth.signOut({ scope: 'others' });
      signedOutOthers = !signOutErr;
    } catch {
      signedOutOthers = false;
    }

    return NextResponse.json(
      { ok: true, signedOutOthers },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/change-password',
      err,
      'Unable to update password right now.'
    );
  }
}
