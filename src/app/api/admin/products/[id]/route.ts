import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildNormalizedName, sanitizeImportedText, toTitleCase } from '@/lib/clean';
import { ALL_CATEGORY_NAMES } from '@/lib/categories/constants';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const patchProductSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  company: z.string().trim().max(120).nullable().optional(),
  category: z.string().trim().max(150).nullable().optional(),
  pack: z.string().trim().max(60).nullable().optional(),
  hsn: z.string().trim().max(20).nullable().optional(),
  mrp: z.coerce.number().nonnegative().nullable().optional(),
  rate: z.coerce.number().nonnegative().optional(),
  gst_percent: z.coerce.number().min(0).max(100).optional(),
  stock_status: z.enum(['in_stock', 'limited', 'out_of_stock']).optional(),
  active: z.boolean().optional(),
});

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit(`admin-prod-get:${getClientIp(request)}`, 120, 60_000);
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { data, error } = await supabase.from('products').select('*').eq('id', id).maybeSingle();
  if (error) {
    return logAndSanitizeError('api/admin/products/[id]:get', error, 'Unable to load product.');
  }
  if (!data) {
    return NextResponse.json({ error: 'Product not found' }, { status: 404 });
  }
  return NextResponse.json(
    { product: data },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = patchProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid product update payload' }, { status: 400 });
  }

  const d = parsed.data;
  const update: Record<string, unknown> = {};
  const extendedFields: Record<string, unknown> = {};

  if (d.name !== undefined) {
    const clean = toTitleCase(sanitizeImportedText(d.name));
    update.name = clean;
    update.normalized_name = buildNormalizedName(clean);
  }
  if (d.company !== undefined) {
    update.company = d.company ? toTitleCase(sanitizeImportedText(d.company)) : null;
  }
  if (d.category !== undefined) {
    const trimmed = d.category?.trim() || null;
    const isOfficial =
      trimmed && ALL_CATEGORY_NAMES.includes(trimmed as (typeof ALL_CATEGORY_NAMES)[number]);
    update.category = trimmed
      ? isOfficial
        ? trimmed
        : toTitleCase(sanitizeImportedText(trimmed))
      : null;
    extendedFields.category_source = 'manual';
    extendedFields.category_confidence = 1;
    extendedFields.category_review_reason = null;
  }
  if (d.pack !== undefined) {
    update.pack = d.pack ? sanitizeImportedText(d.pack).toUpperCase() : null;
  }
  if (d.hsn !== undefined) update.hsn = d.hsn ? sanitizeImportedText(d.hsn) : null;
  if (d.mrp !== undefined) update.mrp = d.mrp;
  if (d.rate !== undefined) update.rate = d.rate;
  if (d.gst_percent !== undefined) update.gst_percent = d.gst_percent;
  if (d.stock_status !== undefined) update.stock_status = d.stock_status;
  if (d.active !== undefined) update.active = d.active;

  const { id } = await context.params;
  const supabase = createAdminClient();
  let res = await supabase
    .from('products')
    .update({ ...update, ...extendedFields })
    .eq('id', id)
    .select('*')
    .single();

  if (res.error && /column .* does not exist/i.test(res.error.message)) {
    res = await supabase.from('products').update(update).eq('id', id).select('*').single();
  }

  if (res.error) {
    return logAndSanitizeError('api/admin/products/[id]:patch', res.error, 'Unable to update product.');
  }
  return NextResponse.json({ product: res.data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { error } = await supabase.from('products').delete().eq('id', id);
  if (error) return logAndSanitizeError('api/admin/products/[id]:delete', error, 'Unable to delete product.');

  return NextResponse.json({ ok: true });
}
