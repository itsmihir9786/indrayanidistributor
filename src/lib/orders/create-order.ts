import { z } from 'zod';
import { sanitizeImportedText } from '@/lib/clean';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { createErrorRef } from '@/lib/security/safe-error';
import { getPublicAppSettings } from '@/lib/settings/public';
import { createAdminClient } from '@/lib/supabase/admin';
import type { BuyerGrade, GradeSettingRow, OrderStatus } from '@/lib/supabase/types';
import { evaluateGradeRule } from './grade-rules';

export const placeOrderSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().uuid('Invalid product ID'),
        qty: z.number().int().min(1, 'Quantity must be at least 1').max(10000),
      })
    )
    .min(1, 'Your order cart is empty')
    .max(200, 'Maximum 200 line items per order'),
  notes: z.string().trim().max(500).optional().default(''),
});

export interface SafeOrderItem {
  id: string;
  product_id: string | null;
  product_name_snapshot: string;
  pack_snapshot: string | null;
  gst_percent_snapshot: number;
  qty: number;
  rate_snapshot: number | null;
}

export interface SafeOrderView {
  id: string;
  status: OrderStatus;
  payment_mode: 'direct';
  notes: string | null;
  subtotal_estimate: number | null;
  gst_estimate: number | null;
  total_estimate: number | null;
  created_at: string;
  updated_at: string;
  items: SafeOrderItem[];
}

export interface OrderItemProblem {
  productId: string;
  name: string;
  rate?: number;
  mrp?: number;
}

export type PlaceOrderOutcome =
  | {
      ok: true;
      order: SafeOrderView;
      message: string;
      requiresApproval: boolean;
    }
  | {
      ok: false;
      blocked: boolean;
      statusCode: 400 | 403 | 404 | 409 | 500;
      code?: 'OUT_OF_STOCK' | 'RATE_EXCEEDS_MRP';
      outOfStockItems?: OrderItemProblem[];
      rateViolationItems?: OrderItemProblem[];
      referenceCode?: string;
      message: string;
    };

export interface NotificationHookPayload {
  orderId: string;
  buyer: {
    id: string;
    name: string;
    grade: BuyerGrade | null;
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
    address: string | null;
    area?: string | null;
    city: string | null;
  };
  status: OrderStatus;
  subtotalEstimate?: number;
  gstEstimate?: number;
  totalEstimate: number;
  notes: string | null;
  items: {
    product_name_snapshot: string;
    pack_snapshot: string | null;
    gst_percent_snapshot?: number;
    qty: number;
    rate_snapshot: number;
  }[];
}

export interface OrderNotificationHooks {
  onOrderCreated?: (payload: NotificationHookPayload) => Promise<void>;
  onBlockedInquiry?: (payload: {
    buyerName: string;
    grade: BuyerGrade | null;
    phone: string | null;
    totalEstimate: number;
    itemCount: number;
    notes: string | null;
  }) => Promise<void>;
}

function computeBreakdownFromItems(
  items: { qty: number; rate_snapshot: number; gst_percent_snapshot: number }[]
): { subtotal: number; gst: number; total: number } {
  let subtotal = 0;
  let gst = 0;
  for (const it of items) {
    const lineSub = Number(it.rate_snapshot || 0) * Number(it.qty || 0);
    const lineGst = lineSub * (Math.max(0, Number(it.gst_percent_snapshot || 0)) / 100);
    subtotal += lineSub;
    gst += lineGst;
  }
  const subtotalEstimate = Math.round(subtotal * 100) / 100;
  const gstEstimate = Math.round(gst * 100) / 100;
  const totalEstimate = Math.round((subtotalEstimate + gstEstimate) * 100) / 100;
  return { subtotal: subtotalEstimate, gst: gstEstimate, total: totalEstimate };
}

/**
 * Places a B2B order for a verified buyer.
 * - Recomputes every line rate, GST, and total strictly from the `products` table.
 * - Rejects out_of_stock items and rate > mrp pricing anomalies with item-level 409 responses.
 * - Enforces internal grade rules without leaking `grade` to the caller.
 */
export async function placeOrderForBuyer(
  params: {
    buyerId: string;
    items: { productId: string; qty: number }[];
    notes?: string;
  },
  hooks?: OrderNotificationHooks
): Promise<PlaceOrderOutcome> {
  const useLocal = !isSupabaseConfigured();
  const settings = await getPublicAppSettings();

  // Merge duplicate productIds if sent by client
  const mergedQty = new Map<string, number>();
  for (const item of params.items) {
    mergedQty.set(item.productId, (mergedQty.get(item.productId) || 0) + item.qty);
  }
  const productIds = Array.from(mergedQty.keys());

  interface LoadedBuyer {
    id: string;
    name: string;
    grade: string | null;
    phone: string | null;
    whatsapp: string | null;
    email: string | null;
    address: string | null;
    area: string | null;
    city: string | null;
    active: boolean;
  }
  interface LoadedProduct {
    id: string;
    name: string;
    pack: string | null;
    mrp: number | null;
    rate: number;
    gst_percent: number;
    active: boolean;
    stock_status: string;
  }

  let buyer: LoadedBuyer | null = null;
  let products: LoadedProduct[] = [];

  if (useLocal) {
    const store = getLocalStore();
    buyer = store.buyers.find((b) => b.id === params.buyerId) || null;
    const idSet = new Set(productIds);
    products = store.products.filter((p) => idSet.has(p.id));
  } else {
    const supabase = createAdminClient();
    const { data: bData, error: buyerErr } = await supabase
      .from('buyers')
      .select('id, name, grade, phone, whatsapp, email, address, area, city, active')
      .eq('id', params.buyerId)
      .maybeSingle();

    if (buyerErr || !bData) {
      buyer = null;
    } else {
      buyer = bData as LoadedBuyer;
    }

    if (buyer && buyer.active) {
      const { data: pData, error: prodErr } = await supabase
        .from('products')
        .select('id, name, pack, mrp, rate, gst_percent, active, stock_status')
        .in('id', productIds);

      if (prodErr) {
        const ref = createErrorRef();
        console.error(`[create-order:products] ref=${ref}`, prodErr);
        return {
          ok: false,
          blocked: false,
          statusCode: 500,
          referenceCode: ref,
          message: `Unable to load products for order calculation right now. (Ref: ${ref})`,
        };
      }
      products = (pData || []) as LoadedProduct[];
    }
  }

  if (!buyer || !buyer.active) {
    return {
      ok: false,
      blocked: false,
      statusCode: 404,
      message: 'Verified buyer account not found or inactive.',
    };
  }

  const productMap = new Map((products || []).map((p) => [String(p.id), p]));
  const computedItems: {
    product_id: string;
    product_name_snapshot: string;
    pack_snapshot: string | null;
    gst_percent_snapshot: number;
    qty: number;
    rate_snapshot: number;
  }[] = [];

  const outOfStockItems: OrderItemProblem[] = [];
  const rateViolationItems: OrderItemProblem[] = [];

  let subtotalEstimate = 0;
  let gstEstimate = 0;

  for (const [pid, qty] of Array.from(mergedQty.entries())) {
    const prod = productMap.get(pid);
    if (!prod || !prod.active) {
      return {
        ok: false,
        blocked: false,
        statusCode: 400,
        message: 'One or more items in your cart are no longer active. Please refresh your cart.',
      };
    }

    if (prod.stock_status === 'out_of_stock') {
      outOfStockItems.push({
        productId: String(prod.id),
        name: String(prod.name),
      });
      continue;
    }

    const rate = Number(prod.rate || 0);
    const mrp = prod.mrp !== null && prod.mrp !== undefined ? Number(prod.mrp) : null;

    if (mrp !== null && mrp > 0 && rate > mrp) {
      rateViolationItems.push({
        productId: String(prod.id),
        name: String(prod.name),
        rate,
        mrp,
      });
      continue;
    }

    const gstPct = Math.max(0, Number(prod.gst_percent || 0));
    const lineSubtotal = rate * qty;
    const lineGst = lineSubtotal * (gstPct / 100);
    subtotalEstimate += lineSubtotal;
    gstEstimate += lineGst;

    computedItems.push({
      product_id: String(prod.id),
      product_name_snapshot: String(prod.name),
      pack_snapshot: prod.pack ? String(prod.pack) : null,
      gst_percent_snapshot: gstPct,
      qty,
      rate_snapshot: Math.round(rate * 100) / 100,
    });
  }

  if (outOfStockItems.length > 0) {
    return {
      ok: false,
      blocked: false,
      statusCode: 409,
      code: 'OUT_OF_STOCK',
      outOfStockItems,
      message: `The following item(s) are currently out of stock: ${outOfStockItems
        .map((i) => i.name)
        .join(', ')}. Remove them from your cart to continue.`,
    };
  }

  if (rateViolationItems.length > 0) {
    console.warn('[create-order:rate-exceeds-mrp]', rateViolationItems);
    return {
      ok: false,
      blocked: false,
      statusCode: 409,
      code: 'RATE_EXCEEDS_MRP',
      rateViolationItems,
      message: `Trade rate exceeds printed MRP for: ${rateViolationItems
        .map((i) => i.name)
        .join(', ')}. Please contact Indrayani Distributor to verify pricing before ordering.`,
    };
  }

  subtotalEstimate = Math.round(subtotalEstimate * 100) / 100;
  gstEstimate = Math.round(gstEstimate * 100) / 100;
  const totalEstimate = Math.round((subtotalEstimate + gstEstimate) * 100) / 100;
  const cleanNotes = params.notes ? sanitizeImportedText(params.notes) : null;

  // Evaluate internal grade rules against GST-inclusive total estimate
  let gradeSetting: GradeSettingRow | null = null;
  if (!useLocal && buyer.grade) {
    const supabase = createAdminClient();
    const { data: gs } = await supabase
      .from('grade_settings')
      .select('grade, max_order_value, requires_approval, blocked, description, updated_at')
      .eq('grade', buyer.grade)
      .maybeSingle();
    gradeSetting = (gs as GradeSettingRow) || null;
  }

  const evalResult = evaluateGradeRule(buyer.grade as BuyerGrade | null, gradeSetting, totalEstimate);

  if (!evalResult.allowed || evalResult.blocked) {
    if (!useLocal) {
      const supabase = createAdminClient();
      const isDemo = process.env.DEMO_MODE?.trim().toLowerCase() === 'true';
      await supabase.from('notification_logs').insert({
        order_id: null,
        channel: 'email',
        recipient: isDemo ? 'demo-admin' : process.env.ADMIN_EMAIL || 'admin',
        status: 'skipped',
        attempts: 1,
        error_message: `Blocked buyer inquiry from ${buyer.name} (Grade ${buyer.grade || '-'}, est ₹${totalEstimate})`,
        metadata: {
          type: 'blocked_inquiry',
          buyerId: buyer.id,
          buyerName: buyer.name,
          grade: buyer.grade,
          subtotalEstimate,
          gstEstimate,
          totalEstimate,
          itemCount: computedItems.length,
          notes: cleanNotes,
        },
      });
    }

    if (hooks?.onBlockedInquiry) {
      await hooks.onBlockedInquiry({
        buyerName: String(buyer.name),
        grade: (buyer.grade as BuyerGrade | null) ?? null,
        phone: buyer.phone ? String(buyer.phone) : null,
        totalEstimate,
        itemCount: computedItems.length,
        notes: cleanNotes,
      });
    }

    return {
      ok: false,
      blocked: true,
      statusCode: 403,
      message: evalResult.buyerMessage,
    };
  }

  const orderStatus: OrderStatus = evalResult.status || 'new';

  if (useLocal) {
    const store = getLocalStore();
    const seq = store.nextOrderSeq++;
    const orderId = `IND-${String(seq).padStart(4, '0')}`;
    const nowIso = new Date().toISOString();

    const safeOrder: SafeOrderView = {
      id: orderId,
      status: orderStatus,
      payment_mode: 'direct',
      notes: cleanNotes,
      subtotal_estimate: settings.showRates ? subtotalEstimate : null,
      gst_estimate: settings.showRates ? gstEstimate : null,
      total_estimate: settings.showRates ? totalEstimate : null,
      created_at: nowIso,
      updated_at: nowIso,
      items: computedItems.map((it, idx) => ({
        id: `${orderId}-item-${idx + 1}`,
        product_id: it.product_id,
        product_name_snapshot: it.product_name_snapshot,
        pack_snapshot: it.pack_snapshot,
        gst_percent_snapshot: it.gst_percent_snapshot,
        qty: it.qty,
        rate_snapshot: settings.showRates ? it.rate_snapshot : null,
      })),
    };

    store.ordersById.set(orderId, { buyerId: buyer.id, order: safeOrder });

    if (hooks?.onOrderCreated) {
      try {
        await hooks.onOrderCreated({
          orderId,
          buyer: {
            id: buyer.id,
            name: buyer.name,
            grade: (buyer.grade as BuyerGrade | null) ?? null,
            phone: buyer.phone,
            whatsapp: buyer.whatsapp,
            email: buyer.email,
            address: buyer.address,
            area: buyer.area,
            city: buyer.city,
          },
          status: orderStatus,
          subtotalEstimate,
          gstEstimate,
          totalEstimate,
          notes: cleanNotes,
          items: computedItems,
        });
      } catch {
        // Ignore notification errors
      }
    }

    return {
      ok: true,
      order: safeOrder,
      message: evalResult.buyerMessage,
      requiresApproval: orderStatus === 'pending_approval',
    };
  }

  const supabase = createAdminClient();
  const baseOrderInsert = {
    buyer_id: buyer.id,
    status: orderStatus,
    payment_mode: 'direct' as const,
    notes: cleanNotes,
    total_estimate: totalEstimate,
  };

  let orderRes = await supabase
    .from('orders')
    .insert({
      ...baseOrderInsert,
      subtotal_estimate: subtotalEstimate,
      gst_estimate: gstEstimate,
    })
    .select('id, status, payment_mode, notes, total_estimate, created_at, updated_at')
    .single();

  if (orderRes.error && /column|subtotal_estimate|gst_estimate/i.test(orderRes.error.message || '')) {
    orderRes = await supabase
      .from('orders')
      .insert(baseOrderInsert)
      .select('id, status, payment_mode, notes, total_estimate, created_at, updated_at')
      .single();
  }

  const { data: orderRow, error: orderErr } = orderRes;

  if (orderErr || !orderRow) {
    const ref = createErrorRef();
    console.error(`[create-order:insert] ref=${ref}`, orderErr);
    return {
      ok: false,
      blocked: false,
      statusCode: 500,
      referenceCode: ref,
      message: `Unable to save your order right now. Please try again. (Ref: ${ref})`,
    };
  }

  const itemsInsert = computedItems.map((it) => ({
    order_id: orderRow.id,
    ...it,
  }));

  const { data: insertedItems, error: itemsErr } = await supabase
    .from('order_items')
    .insert(itemsInsert)
    .select(
      'id, product_id, product_name_snapshot, pack_snapshot, gst_percent_snapshot, qty, rate_snapshot'
    );

  if (itemsErr) {
    const ref = createErrorRef();
    console.error(`[create-order:items] ref=${ref}`, itemsErr);
    return {
      ok: false,
      blocked: false,
      statusCode: 500,
      referenceCode: ref,
      message: `Unable to save order line items right now. Please contact support. (Ref: ${ref})`,
    };
  }

  if (hooks?.onOrderCreated) {
    try {
      await hooks.onOrderCreated({
        orderId: String(orderRow.id),
        buyer: {
          id: String(buyer.id),
          name: String(buyer.name),
          grade: (buyer.grade as BuyerGrade | null) ?? null,
          phone: buyer.phone ? String(buyer.phone) : null,
          whatsapp: buyer.whatsapp ? String(buyer.whatsapp) : null,
          email: buyer.email ? String(buyer.email) : null,
          address: buyer.address ? String(buyer.address) : null,
          area: buyer.area ? String(buyer.area) : null,
          city: buyer.city ? String(buyer.city) : null,
        },
        status: orderStatus,
        subtotalEstimate,
        gstEstimate,
        totalEstimate,
        notes: cleanNotes,
        items: computedItems,
      });
    } catch {
      // Notifications must never fail order placement
    }
  }

  const safeOrder: SafeOrderView = {
    id: String(orderRow.id),
    status: orderRow.status as OrderStatus,
    payment_mode: 'direct',
    notes: orderRow.notes ? String(orderRow.notes) : null,
    subtotal_estimate: settings.showRates ? subtotalEstimate : null,
    gst_estimate: settings.showRates ? gstEstimate : null,
    total_estimate: settings.showRates ? totalEstimate : null,
    created_at: String(orderRow.created_at),
    updated_at: String(orderRow.updated_at),
    items: (insertedItems || []).map((it) => ({
      id: String(it.id),
      product_id: it.product_id ? String(it.product_id) : null,
      product_name_snapshot: String(it.product_name_snapshot),
      pack_snapshot: it.pack_snapshot ? String(it.pack_snapshot) : null,
      gst_percent_snapshot: Number(it.gst_percent_snapshot || 0),
      qty: Number(it.qty),
      rate_snapshot: settings.showRates ? Number(it.rate_snapshot) : null,
    })),
  };

  return {
    ok: true,
    order: safeOrder,
    message: evalResult.buyerMessage,
    requiresApproval: orderStatus === 'pending_approval',
  };
}

function mapRawOrderToSafeView(
  o: Record<string, unknown>,
  showRates: boolean
): SafeOrderView {
  const rawItems = (o.order_items as Record<string, unknown>[]) || [];
  const breakdown = computeBreakdownFromItems(
    rawItems.map((it) => ({
      qty: Number(it.qty || 0),
      rate_snapshot: Number(it.rate_snapshot || 0),
      gst_percent_snapshot: Number(it.gst_percent_snapshot || 0),
    }))
  );

  const subVal =
    o.subtotal_estimate !== undefined && o.subtotal_estimate !== null
      ? Number(o.subtotal_estimate)
      : breakdown.subtotal;
  const gstVal =
    o.gst_estimate !== undefined && o.gst_estimate !== null
      ? Number(o.gst_estimate)
      : breakdown.gst;

  return {
    id: String(o.id),
    status: o.status as OrderStatus,
    payment_mode: 'direct',
    notes: o.notes ? String(o.notes) : null,
    subtotal_estimate: showRates ? subVal : null,
    gst_estimate: showRates ? gstVal : null,
    total_estimate: showRates ? Number(o.total_estimate) : null,
    created_at: String(o.created_at),
    updated_at: String(o.updated_at),
    items: rawItems.map((it) => ({
      id: String(it.id),
      product_id: it.product_id ? String(it.product_id) : null,
      product_name_snapshot: String(it.product_name_snapshot),
      pack_snapshot: it.pack_snapshot ? String(it.pack_snapshot) : null,
      gst_percent_snapshot: Number(it.gst_percent_snapshot || 0),
      qty: Number(it.qty),
      rate_snapshot: showRates ? Number(it.rate_snapshot) : null,
    })),
  };
}

export async function getOrdersForBuyer(buyerId: string): Promise<SafeOrderView[]> {
  if (!isSupabaseConfigured()) {
    const store = getLocalStore();
    return Array.from(store.ordersById.values())
      .filter((entry) => entry.buyerId === buyerId)
      .map((entry) => entry.order)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  const supabase = createAdminClient();
  const settings = await getPublicAppSettings();

  const { data: orders, error } = await supabase
    .from('orders')
    .select(
      '*, order_items(id, product_id, product_name_snapshot, pack_snapshot, gst_percent_snapshot, qty, rate_snapshot)'
    )
    .eq('buyer_id', buyerId)
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    throw new Error(error.message);
  }

  return (orders || []).map((o) =>
    mapRawOrderToSafeView(o as Record<string, unknown>, settings.showRates)
  );
}

export async function getOrderByIdForBuyer(
  orderId: string,
  buyerId: string
): Promise<SafeOrderView | null> {
  if (!isSupabaseConfigured()) {
    const entry = getLocalStore().ordersById.get(orderId);
    if (!entry || entry.buyerId !== buyerId) return null;
    return entry.order;
  }

  const supabase = createAdminClient();
  const settings = await getPublicAppSettings();

  const { data: o, error } = await supabase
    .from('orders')
    .select(
      '*, order_items(id, product_id, product_name_snapshot, pack_snapshot, gst_percent_snapshot, qty, rate_snapshot)'
    )
    .eq('id', orderId)
    .eq('buyer_id', buyerId)
    .maybeSingle();

  if (error || !o) return null;

  return mapRawOrderToSafeView(o as Record<string, unknown>, settings.showRates);
}
