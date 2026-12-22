import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getSiteUrl, isDemoMode } from '@/lib/env';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  buildDemoOrderWhatsAppText,
  buildWhatsAppMeUrl,
  createWhatsAppProviderFromEnv,
  DEFAULT_OWNER_WHATSAPP,
} from '@/lib/whatsapp/provider';

const updateOrderSchema = z.object({
  status: z
    .enum(['new', 'pending_approval', 'confirmed', 'packed', 'dispatched', 'delivered', 'cancelled'])
    .optional(),
  notes: z.string().max(1000).optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const supabase = createAdminClient();
  const [{ data: order, error }, { data: settings }] = await Promise.all([
    supabase
      .from('orders')
      .select('*, buyers(*), order_items(*)')
      .eq('id', id)
      .maybeSingle(),
    supabase
      .from('app_settings')
      .select('shop_name, shop_dlno, shop_gstin, shop_phone, shop_address, admin_whatsapp')
      .eq('id', 'default')
      .maybeSingle(),
  ]);

  if (error) return logAndSanitizeError('api/admin/orders/[id]:get', error, 'Unable to load order details.');
  if (!order) return NextResponse.json({ error: 'Order not found' }, { status: 404 });

  const demoMode = isDemoMode();
  const whatsappConfigured = Boolean(createWhatsAppProviderFromEnv());
  const waTarget = demoMode
    ? process.env.DEMO_ALERT_WHATSAPP?.trim() || DEFAULT_OWNER_WHATSAPP
    : settings?.admin_whatsapp?.trim() ||
      process.env.ADMIN_WHATSAPP_NUMBER?.trim() ||
      DEFAULT_OWNER_WHATSAPP;

  const siteUrl = getSiteUrl();
  const orderUrl = `${siteUrl}/admin/orders/${encodeURIComponent(order.id)}`;
  const buyer = order.buyers as { name?: string; area?: string | null; city?: string | null } | null;
  const items = (order.order_items as unknown[] | null) || [];
  const text = buildDemoOrderWhatsAppText({
    orderId: String(order.id),
    buyerName: buyer?.name || 'Buyer',
    area: buyer?.area || null,
    city: buyer?.city || null,
    itemCount: items.length,
    totalEstimate: Number(order.total_estimate || 0),
    orderUrl,
  });
  const ownerWhatsappUrl = buildWhatsAppMeUrl(waTarget, text);

  return NextResponse.json({
    order,
    shopSettings: settings || null,
    demoMode,
    whatsappConfigured,
    ownerWhatsappUrl,
    demoWhatsappUrl: ownerWhatsappUrl,
  });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const parsed = updateOrderSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid order update payload' }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('orders')
    .update(parsed.data)
    .eq('id', id)
    .select('*, buyers(*), order_items(*)')
    .single();

  if (error) return logAndSanitizeError('api/admin/orders/[id]:patch', error, 'Unable to update order.');
  return NextResponse.json({ order: data });
}
