import { NextResponse } from 'next/server';
import {
  getAdminCookieOptions,
  setInMemoryAdminRevokedBefore,
} from '@/lib/auth/admin-session';
import { isSupabaseConfigured } from '@/lib/env';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { createSupabaseServerClient, getAuthenticatedAdmin } from '@/lib/supabase/server';

export async function POST() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const nowMs = Date.now() + 1000;
    setInMemoryAdminRevokedBefore(nowMs);

    if (isSupabaseConfigured()) {
      try {
        const adminDb = createAdminClient();
        await adminDb
          .from('app_settings')
          .update({ admin_sessions_revoked_at: new Date(nowMs).toISOString() })
          .eq('id', 'default');
      } catch {
        // Ignore if migration 0007 column is not yet added
      }

      try {
        const serverClient = await createSupabaseServerClient();
        await serverClient.auth.signOut({ scope: 'global' });
      } catch {
        // Ignore when signed in via env password session only
      }
    }

    const opts = getAdminCookieOptions();
    const res = NextResponse.json({ ok: true });
    res.cookies.set(opts.name, '', { ...opts, maxAge: 0 });
    return res;
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/sessions/revoke',
      err,
      'Unable to sign out all sessions right now.'
    );
  }
}
