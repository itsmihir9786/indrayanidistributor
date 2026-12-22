import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { getPublicEnv } from '@/lib/env';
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

/**
 * Verifies the current Supabase Auth user has the admin role (via app_metadata.role === 'admin'
 * or presence in public.admin_users). Returns null if unauthenticated or non-admin.
 */
export async function getAuthenticatedAdmin(): Promise<AdminUser | null> {
  try {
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
