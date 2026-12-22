import { NextResponse } from 'next/server';
import { getSiteUrl, isDemoMode } from '@/lib/env';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import {
  buildDemoOrderWhatsAppText,
  buildWhatsAppMeUrl,
  DEFAULT_OWNER_WHATSAPP,
} from '@/lib/whatsapp/provider';

async function resolveOwnerWhatsAppNumber(): Promise<string> {
  if (isDemoMode()) {
    return process.env.DEMO_ALERT_WHATSAPP?.trim() || DEFAULT_OWNER_WHATSAPP;
  }

  try {
    const supabase = createAdminClient();
    const { data } = await supabase
      .from('app_settings')
      .select('admin_whatsapp')
      .eq('id', 'default')
      .maybeSingle();
    if (data?.admin_whatsapp?.trim()) {
      return data.admin_whatsapp.trim();
    }
  } catch {
    // Fallback to env/default
  }

  return process.env.ADMIN_WHATSAPP_NUMBER?.trim() || DEFAULT_OWNER_WHATSAPP;
}

export async function GET(request: Request) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const targetWa = await resolveOwnerWhatsAppNumber();
    const { searchParams } = new URL(request.url);
    const isTest = searchParams.get('test') === '1';
    const orderId = searchParams.get('orderId')?.trim();
    const siteUrl = getSiteUrl();

    if (isTest) {
      const text = buildDemoOrderWhatsAppText({
        orderId: 'TEST-0001',
        buyerName: 'Sample Medical Store',
        area: 'Kalyan',
        city: 'Kalyan',
        itemCount: 1,
        totalEstimate: 1050,
        orderUrl: `${siteUrl}/admin/orders`,
      });
      const waUrl = buildWhatsAppMeUrl(targetWa, text);
      if (!waUrl) {
        return NextResponse.json({ error: 'Invalid WhatsApp target number.' }, { status: 400 });
      }
      return NextResponse.redirect(waUrl, 302);
    }

    if (!orderId) {
      return NextResponse.json({ error: 'Missing orderId' }, { status: 400 });
    }

    const supabase = createAdminClient();
    const { data: order, error } = await supabase
      .from('orders')
      .select('id, total_estimate, buyers(name, area, city), order_items(id)')
      .eq('id', orderId)
      .maybeSingle();

    if (error || !order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const buyer = order.buyers as unknown as {
      name?: string;
      area?: string | null;
      city?: string | null;
    } | null;
    const items = (order.order_items as unknown[] | null) || [];
    const orderUrl = `${siteUrl}/admin/orders/${encodeURIComponent(String(order.id))}`;
    const text = buildDemoOrderWhatsAppText({
      orderId: String(order.id),
      buyerName: buyer?.name || 'Buyer',
      area: buyer?.area || null,
      city: buyer?.city || null,
      itemCount: items.length,
      totalEstimate: Number(order.total_estimate || 0),
      orderUrl,
    });

    const waUrl = buildWhatsAppMeUrl(targetWa, text);
    if (!waUrl) {
      return NextResponse.json({ error: 'Invalid WhatsApp target number.' }, { status: 400 });
    }

    return NextResponse.redirect(waUrl, 302);
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/notifications/whatsapp-link',
      err,
      'Unable to build WhatsApp link right now.'
    );
  }
}
