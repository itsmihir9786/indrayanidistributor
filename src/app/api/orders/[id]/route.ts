import { NextResponse } from 'next/server';
import { getBuyerSessionFromCookies } from '@/lib/auth/buyer-session';
import { getOrderByIdForBuyer } from '@/lib/orders/create-order';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getPublicAppSettings } from '@/lib/settings/public';
import {
  buildBuyerOrderWhatsAppText,
  buildWhatsAppMeUrl,
  formatIndianWhatsAppDisplay,
  normalizeWhatsAppDigits,
} from '@/lib/whatsapp/provider';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getBuyerSessionFromCookies();
  if (!session) {
    return NextResponse.json({ error: 'Please verify your buyer account first.' }, { status: 401 });
  }

  const { id } = await context.params;
  if (!id || !/^IND-\d{4,}$/i.test(id)) {
    return NextResponse.json({ error: 'Invalid order number' }, { status: 400 });
  }

  try {
    const [order, publicSettings] = await Promise.all([
      getOrderByIdForBuyer(id.toUpperCase(), session.buyerId),
      getPublicAppSettings(),
    ]);
    if (!order) {
      return NextResponse.json({ error: 'Order not found' }, { status: 404 });
    }

    const supportWaDigits = publicSettings.shopWhatsapp?.trim()
      ? normalizeWhatsAppDigits(publicSettings.shopWhatsapp.trim())
      : '';
    const buyerText = buildBuyerOrderWhatsAppText({
      buyerName: session.name,
      orderId: order.id,
      itemCount: order.items.length,
    });

    return NextResponse.json({
      order,
      whatsappOrderUrl: buildWhatsAppMeUrl(supportWaDigits, buyerText),
      whatsappDisplay: formatIndianWhatsAppDisplay(supportWaDigits),
    });
  } catch (err) {
    return logAndSanitizeError('api/orders/[id]', err, 'Unable to load order details right now.');
  }
}
