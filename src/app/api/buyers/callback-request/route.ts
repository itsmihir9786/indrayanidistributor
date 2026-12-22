import { randomBytes, randomUUID } from 'crypto';
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizePhones, sanitizeImportedText } from '@/lib/clean';
import { isDemoMode, isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { notifyAdminCallbackRequest } from '@/lib/notify';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import type { BuyerGrade } from '@/lib/supabase/types';
import { createAdminClient } from '@/lib/supabase/admin';

const callbackSchema = z.object({
  buyerId: z.string().uuid('Invalid buyer selection'),
  phone: z.string().trim().min(10, 'Enter a valid 10-digit mobile number').max(25),
  notes: z.string().trim().max(400).optional().default(''),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        name: z.string().max(200),
        qty: z.number().int().min(1).max(10000),
      })
    )
    .max(200)
    .optional()
    .default([]),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = checkRateLimit(`buyer-callback:${ip}`, 10, 60 * 60_000);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: 'Too many callback requests. Please wait a while before trying again.' },
        { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
      );
    }

    const body = await request.json().catch(() => null);
    const parsed = callbackSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Please enter a valid 10-digit phone number.' },
        { status: 400 }
      );
    }

    const phoneRes = normalizePhones([parsed.data.phone]);
    if (!phoneRes.primary) {
      return NextResponse.json(
        { error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' },
        { status: 400 }
      );
    }

    const referenceCode = `CB-${randomBytes(3).toString('hex').toUpperCase()}`;
    const cleanNotes = parsed.data.notes ? sanitizeImportedText(parsed.data.notes) : null;
    const cartSnapshot = parsed.data.items.map((it) => ({
      productId: it.productId,
      name: sanitizeImportedText(it.name),
      qty: it.qty,
    }));

    if (!isSupabaseConfigured()) {
      const buyer = getLocalStore().buyers.find((b) => b.id === parsed.data.buyerId);
      if (!buyer || !buyer.active) {
        return NextResponse.json(
          { error: 'Selected buyer account could not be found.' },
          { status: 404 }
        );
      }

      getLocalStore().callbacks.unshift({
        id: randomUUID(),
        reference_code: referenceCode,
        buyer_id: buyer.id,
        buyer_name: buyer.name,
        phone: phoneRes.primary,
        notes: cleanNotes,
        cart_snapshot: cartSnapshot,
        created_at: new Date().toISOString(),
      });

      await notifyAdminCallbackRequest({
        referenceCode,
        buyerName: buyer.name,
        grade: buyer.grade,
        area: buyer.area,
        city: buyer.city,
        phone: phoneRes.primary,
        notes: cleanNotes,
        itemCount: cartSnapshot.length,
      });

      return NextResponse.json(
        {
          success: true,
          referenceCode,
          message: `Callback request saved (${referenceCode}). Indrayani Distributor will call you back shortly.`,
        },
        { status: 201 }
      );
    }

    const supabase = createAdminClient();
    const { data: buyer, error: buyerErr } = await supabase
      .from('buyers')
      .select('id, name, grade, area, city, active')
      .eq('id', parsed.data.buyerId)
      .maybeSingle();

    if (buyerErr) {
      return logAndSanitizeError(
        'api/buyers/callback-request:lookup',
        buyerErr,
        'Unable to submit callback request right now.'
      );
    }

    if (!buyer || !buyer.active) {
      return NextResponse.json(
        { error: 'Selected buyer account could not be found.' },
        { status: 404 }
      );
    }

    const { error: insertErr } = await supabase.from('callback_requests').insert({
      reference_code: referenceCode,
      buyer_id: buyer.id,
      buyer_name: String(buyer.name),
      phone: phoneRes.primary,
      notes: cleanNotes,
      cart_snapshot: cartSnapshot,
      status: 'pending',
    });

    // Graceful fallback if migration 0004 hasn't been pushed yet
    if (insertErr) {
      await supabase.from('notification_logs').insert({
        order_id: null,
        channel: 'email',
        recipient: isDemoMode() ? 'demo-admin' : process.env.ADMIN_EMAIL || 'admin',
        status: 'skipped',
        attempts: 1,
        error_message: `Callback request ${referenceCode} for ${buyer.name} (${phoneRes.primary})`,
        metadata: {
          type: 'callback_request',
          referenceCode,
          buyerId: buyer.id,
          buyerName: buyer.name,
          phone: phoneRes.primary,
          notes: cleanNotes,
          cartSnapshot,
        },
      });
    }

    await notifyAdminCallbackRequest({
      referenceCode,
      buyerName: String(buyer.name),
      grade: (buyer.grade as BuyerGrade | null) ?? null,
      area: buyer.area ? String(buyer.area) : null,
      city: buyer.city ? String(buyer.city) : null,
      phone: phoneRes.primary,
      notes: cleanNotes,
      itemCount: cartSnapshot.length,
    });

    return NextResponse.json(
      {
        success: true,
        referenceCode,
        message: `Callback request saved (${referenceCode}). Indrayani Distributor will call you back shortly.`,
      },
      { status: 201 }
    );
  } catch (err) {
    return logAndSanitizeError(
      'api/buyers/callback-request',
      err,
      'Unable to save callback request right now.'
    );
  }
}
