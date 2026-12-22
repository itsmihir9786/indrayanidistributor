import { NextResponse } from 'next/server';
import { getAdminCookieOptions } from '@/lib/auth/admin-session';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.signOut();
  } catch {
    // Ignore errors when env is not configured
  }
  const opts = getAdminCookieOptions();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(opts.name, '', { ...opts, maxAge: 0 });
  return res;
}
