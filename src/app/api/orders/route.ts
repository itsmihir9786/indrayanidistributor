import { NextResponse } from 'next/server';
import { getBuyerSessionFromCookies } from '@/lib/auth/buyer-session';
import { notifyAdminBlockedInquiry, notifyOrderCreated } from '@/lib/notify';
import {
  getOrdersForBuyer,
  placeOrderForBuyer,
  placeOrderSchema,
} from '@/lib/orders/create-order';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';

export async function GET() {
  try {
    const session = await getBuyerSessionFromCookies();
    if (!session) {
      return NextResponse.json({ error: 'Please verify your buyer account first.' }, { status: 401 });
    }

    const orders = await getOrdersForBuyer(session.buyerId);
    return NextResponse.json({ orders });
  } catch (err) {
    return logAndSanitizeError('api/orders:get', err, 'Unable to load your orders right now.');
  }
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`order-place:${ip}`, 20, 10 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many order submissions. Please wait a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const session = await getBuyerSessionFromCookies();
    if (!session) {
      return NextResponse.json(
        { error: 'Please select and verify your shop/hospital before placing an order.' },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = placeOrderSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid order items' },
        { status: 400 }
      );
    }

    const outcome = await placeOrderForBuyer(
      {
        buyerId: session.buyerId,
        items: parsed.data.items,
        notes: parsed.data.notes,
      },
      {
        onOrderCreated: (payload) => notifyOrderCreated(payload),
        onBlockedInquiry: (payload) => notifyAdminBlockedInquiry(payload),
      }
    );

    if (!outcome.ok) {
      return NextResponse.json(
        {
          error: outcome.message,
          blocked: outcome.blocked,
          code: outcome.code,
          outOfStockItems: outcome.outOfStockItems,
          rateViolationItems: outcome.rateViolationItems,
          referenceCode: outcome.referenceCode,
        },
        { status: outcome.statusCode }
      );
    }

    console.info(
      `[buyer-order] Buyer placed order: buyerId=${session.buyerId} name="${session.name}" orderId=${outcome.order.id} items=${outcome.order.items.length}`
    );

    return NextResponse.json(
      {
        order: outcome.order,
        message: outcome.message,
        requiresApproval: outcome.requiresApproval,
      },
      { status: 201 }
    );
  } catch (err) {
    return logAndSanitizeError('api/orders:post', err, 'Unable to place your order right now.');
  }
}
