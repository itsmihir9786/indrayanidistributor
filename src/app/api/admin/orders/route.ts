import { NextResponse } from 'next/server';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const status = searchParams.get('status') || '';
  const grade = searchParams.get('grade') || '';
  const q = (searchParams.get('q') || '').trim().toLowerCase();

  const supabase = createAdminClient();
  let query = supabase
    .from('orders')
    .select(
      '*, buyers(id, name, type, grade, phone, whatsapp, city, area), order_items(id, product_id, product_name_snapshot, pack_snapshot, qty, rate_snapshot, gst_percent_snapshot)'
    )
    .order('created_at', { ascending: false })
    .limit(250);

  if (status) {
    query = query.eq('status', status);
  }

  const { data, error } = await query;
  if (error) {
    return logAndSanitizeError('api/admin/orders', error, 'Unable to load orders.');
  }

  let rows = (data || []) as unknown as {
    id: string;
    buyers: { name: string; grade: string | null; phone: string | null } | null;
  }[];

  if (grade) {
    rows = rows.filter((r) =>
      grade === 'ungraded' ? !r.buyers?.grade : r.buyers?.grade === grade
    );
  }

  if (q) {
    rows = rows.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        (r.buyers?.name || '').toLowerCase().includes(q) ||
        (r.buyers?.phone || '').includes(q)
    );
  }

  return NextResponse.json({ orders: rows });
}
