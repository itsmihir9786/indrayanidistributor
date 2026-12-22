import { NextResponse } from 'next/server';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized: admin access required' }, { status: 401 });
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('import_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(30);

  if (error) {
    return logAndSanitizeError('api/admin/import/logs', error, 'Unable to load import history.');
  }

  return NextResponse.json({ logs: data || [] });
}
