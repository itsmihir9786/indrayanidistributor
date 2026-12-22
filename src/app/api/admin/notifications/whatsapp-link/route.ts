import { NextResponse } from 'next/server';
import { getSiteUrl, isSupabaseConfigured } from '@/lib/env';
import { resolveOwnerWhatsAppNumber } from '@/lib/notify';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { buildOwnerOrderWhatsAppText, buildWhatsAppMeUrl } from '@/lib/whatsapp/provider';

export async function GET(request: Request) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const targetWa = resolveOwnerWhatsAppNumber();
    if (!targetWa) {
      return NextResponse.json(
        { error: 'Owner WhatsApp number is not configured on the server.' },
        { status: 400 }
      );
    }

    const { searchParams } = new URL(request.url);
    const isTest = searchParams.get('test') === '1';
    const orderId = searchParams.get('orderId')?.trim();
    const siteUrl = getSiteUrl();

    if (isTest) {
      const text = buildOwnerOrderWhatsAppText({
        orderId: 'TEST-0001',
        buyerName: 'Sample Medical Store',
        area: 'Test Area',
        city: 'Thane',
        itemCount: 3,
        orderUrl: `${siteUrl}/admin/orders`,
      });
      const waUrl = buildWhatsAppMeUrl(targetWa, text);
      if (!waUrl) {
        return NextResponse.json({ error: 'Invalid owner WhatsApp number.' }, { status: 400 });
      }
      return NextResponse.redirect(waUrl, 302);
    }

    if (!orderId) {
      return NextResponse.json({ error: 'Missing orderId' }, { status: 400 });
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
    }

    const supabase = createAdminClient();
    const { data: order, error } = await supabase
      .from('orders')
      .select('id, buyers(name, area, city), order_items(id)')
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
    const text = buildOwnerOrderWhatsAppText({
      orderId: String(order.id),
      buyerName: buyer?.name || 'Buyer',
      area: buyer?.area || null,
      city: buyer?.city || null,
      itemCount: items.length,
      orderUrl,
    });

    const waUrl = buildWhatsAppMeUrl(targetWa, text);
    if (!waUrl) {
      return NextResponse.json({ error: 'Invalid owner WhatsApp number.' }, { status: 400 });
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
