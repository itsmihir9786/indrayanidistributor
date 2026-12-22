import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getBuyerSessionFromCookies } from '@/lib/auth/buyer-session';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getPublicAppSettings } from '@/lib/settings/public';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const statusQuerySchema = z.object({
  productIds: z.array(z.string().uuid()).min(1).max(200),
});

/**
 * Refreshes stock status and optional MRP (when enabled by admin) for cart items.
 * Never selects or returns trade rates, GST, or totals.
 */
export async function POST(request: Request) {
  try {
    const session = await getBuyerSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: 'Buyer verification required' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = statusQuerySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid product IDs' }, { status: 400 });
    }

    const settings = await getPublicAppSettings();

    if (!isSupabaseConfigured()) {
      const store = getLocalStore();
      const idSet = new Set(parsed.data.productIds);
      const items = store.products
        .filter((p) => p.active && idSet.has(p.id))
        .map((p) => ({
          id: p.id,
          mrp: settings.showMrp ? p.mrp : null,
          stock_status: p.stock_status,
        }));

      return NextResponse.json({
        showMrp: settings.showMrp,
        items,
      });
    }

    const supabase = createAdminClient();
    const cols = settings.showMrp ? 'id, mrp, stock_status' : 'id, stock_status';
    const { data, error } = await supabase
      .from('products')
      .select(cols)
      .eq('active', true)
      .in('id', parsed.data.productIds);

    if (error) {
      return logAndSanitizeError('api/products/rates', error, 'Unable to refresh item status.');
    }

    const rows = ((data || []) as unknown) as {
      id: string;
      mrp?: number | string | null;
      stock_status: string;
    }[];

    const items = rows.map((p) => ({
      id: String(p.id),
      mrp: settings.showMrp && p.mrp !== null && p.mrp !== undefined ? Number(p.mrp) : null,
      stock_status: p.stock_status,
    }));

    return NextResponse.json({
      showMrp: settings.showMrp,
      items,
    });
  } catch (err) {
    return logAndSanitizeError('api/products/rates', err, 'Unable to refresh item status.');
  }
}
