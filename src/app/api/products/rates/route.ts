import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getBuyerSessionFromCookies } from '@/lib/auth/buyer-session';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getPublicAppSettings } from '@/lib/settings/public';
import { createAdminClient } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

const ratesQuerySchema = z.object({
  productIds: z.array(z.string().uuid()).min(1).max(200),
});

export async function POST(request: Request) {
  try {
    const session = await getBuyerSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: 'Buyer verification required' }, { status: 401 });
    }

    const body = await request.json().catch(() => null);
    const parsed = ratesQuerySchema.safeParse(body);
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
          mrp: p.mrp,
          rate: settings.showRates ? p.rate : null,
          gst_percent: p.gst_percent,
          stock_status: p.stock_status,
        }));

      return NextResponse.json({
        showRates: settings.showRates,
        items,
      });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('products')
      .select('id, mrp, rate, gst_percent, stock_status')
      .eq('active', true)
      .in('id', parsed.data.productIds);

    if (error) {
      return logAndSanitizeError('api/products/rates', error, 'Unable to refresh product rates.');
    }

    const items = (data || []).map((p) => ({
      id: String(p.id),
      mrp: p.mrp !== null && p.mrp !== undefined ? Number(p.mrp) : null,
      rate: settings.showRates ? Number(p.rate) : null,
      gst_percent: Number(p.gst_percent || 0),
      stock_status: p.stock_status,
    }));

    return NextResponse.json({
      showRates: settings.showRates,
      items,
    });
  } catch (err) {
    return logAndSanitizeError('api/products/rates', err, 'Unable to refresh product rates.');
  }
}
