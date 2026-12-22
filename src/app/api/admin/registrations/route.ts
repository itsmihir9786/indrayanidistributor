import { NextResponse } from 'next/server';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('pending_registrations')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(100);

  if (error) return logAndSanitizeError('api/admin/registrations', error, 'Unable to load registration requests.');
  return NextResponse.json({ registrations: data || [] });
}
