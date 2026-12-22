import { NextResponse } from 'next/server';
import { getBuyerSessionFromCookies } from '@/lib/auth/buyer-session';
import { getOrderByIdForBuyer } from '@/lib/orders/create-order';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getPublicAppSettings } from '@/lib/settings/public';
import {
  buildBuyerOrderWhatsAppText,
  buildWhatsAppMeUrl,
  DEFAULT_OWNER_WHATSAPP,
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

    const ownerWaDigits = normalizeWhatsAppDigits(
      publicSettings.shopWhatsapp?.trim() || DEFAULT_OWNER_WHATSAPP
    );
    const buyerText = buildBuyerOrderWhatsAppText({
      orderId: order.id,
      shopName: publicSettings.shopName,
      itemCount: order.items.length,
      totalEstimate: order.total_estimate,
    });

    return NextResponse.json({
      order,
      whatsappOrderUrl: buildWhatsAppMeUrl(ownerWaDigits, buyerText),
      whatsappDisplay: formatIndianWhatsAppDisplay(ownerWaDigits),
    });
  } catch (err) {
    return logAndSanitizeError('api/orders/[id]', err, 'Unable to load order details right now.');
  }
}
