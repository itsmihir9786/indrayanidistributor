import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import {
  getAdminCookieToken,
  getInMemoryAdminRevokedBefore,
  setInMemoryAdminRevokedBefore,
  verifySignedAdminToken,
} from '@/lib/auth/admin-session';
import { getPublicEnv, isSupabaseConfigured } from '@/lib/env';
import { createAdminClient } from './admin';

export async function createSupabaseServerClient() {
  const cookieStore = await cookies();
  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY } = getPublicEnv();

  return createServerClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => {
            cookieStore.set(name, value, options);
          });
        } catch {
          // Called from a Server Component where setting cookies is a no-op
        }
      },
    },
  });
}

export interface AdminUser {
  id: string;
  email: string;
}

async function resolveAdminRevokedBeforeMs(): Promise<number> {
  const mem = getInMemoryAdminRevokedBefore();
  if (!isSupabaseConfigured()) return mem;
  try {
    const adminDb = createAdminClient();
    const { data, error } = await adminDb
      .from('app_settings')
      .select('admin_sessions_revoked_at')
      .eq('id', 'default')
      .maybeSingle();
    if (!error && data?.admin_sessions_revoked_at) {
      const dbMs = new Date(String(data.admin_sessions_revoked_at)).getTime();
      if (Number.isFinite(dbMs)) {
        const latest = Math.max(mem, dbMs);
        setInMemoryAdminRevokedBefore(latest);
        return latest;
      }
    }
  } catch {
    // Fallback gracefully when migration 0007 column is not yet present
  }
  return mem;
}

/**
 * Verifies either the signed httpOnly admin session cookie (created via ADMIN_LOGIN_PASSWORD)
 * or a Supabase Auth user with admin privileges. Never accepts buyer session cookies.
 */
export async function getAuthenticatedAdmin(): Promise<AdminUser | null> {
  try {
    const cookieToken = await getAdminCookieToken();
    if (cookieToken) {
      const revokedBeforeMs = await resolveAdminRevokedBeforeMs();
      const verified = verifySignedAdminToken(cookieToken, revokedBeforeMs);
      if (verified) {
        return {
          id: 'env-admin',
          email: process.env.ADMIN_EMAIL?.trim() || 'admin',
        };
      }
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error,
    } = await supabase.auth.getUser();

    if (error || !user) return null;

    if (user.app_metadata?.role === 'admin') {
      return { id: user.id, email: user.email || '' };
    }

    const adminDb = createAdminClient();
    const { data: adminRow } = await adminDb
      .from('admin_users')
      .select('user_id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (adminRow) {
      return { id: user.id, email: user.email || '' };
    }
    return null;
  } catch {
    return null;
  }
}
