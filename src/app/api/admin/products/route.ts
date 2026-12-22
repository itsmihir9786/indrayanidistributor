import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildNormalizedName, sanitizeImportedText, toTitleCase } from '@/lib/clean';
import { classifyProduct } from '@/lib/categories/classify';
import { ALL_CATEGORY_NAMES, LOW_CONFIDENCE_THRESHOLD } from '@/lib/categories/constants';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const createProductSchema = z.object({
  name: z.string().trim().min(1, 'Product name is required').max(200),
  company: z.string().trim().max(120).optional().nullable(),
  category: z.string().trim().max(150).optional().nullable(),
  pack: z.string().trim().max(60).optional().nullable(),
  hsn: z.string().trim().max(20).optional().nullable(),
  mrp: z.coerce.number().nonnegative().optional().nullable(),
  rate: z.coerce.number().nonnegative(),
  gst_percent: z.coerce.number().min(0).max(100).default(5),
  stock_status: z.enum(['in_stock', 'limited', 'out_of_stock']).default('in_stock'),
  active: z.boolean().default(true),
});

export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim();
  const stock = searchParams.get('stock') || '';
  const activeParam = searchParams.get('active') || '';
  const categoryParam = (searchParams.get('category') || '').trim();
  const imageParam = searchParams.get('image') || '';
  const reviewOnly = searchParams.get('review') === 'true';
  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize') || 30)));

  const supabase = createAdminClient();

  const runQuery = async (withExtendedCols: boolean) => {
    let query = supabase.from('products').select('*', { count: 'exact' });

    if (q) {
      const norm = buildNormalizedName(q);
      query = query.or(
        `normalized_name.ilike.%${norm}%,company.ilike.%${q}%,category.ilike.%${q}%`
      );
    }
    if (stock) query = query.eq('stock_status', stock);
    if (activeParam === 'true') query = query.eq('active', true);
    if (activeParam === 'false') query = query.eq('active', false);
    if (categoryParam) query = query.eq('category', categoryParam);
    if (withExtendedCols) {
      if (imageParam === 'with_image') query = query.not('image_url', 'is', null);
      if (imageParam === 'without_image') query = query.is('image_url', null);
    }

    if (reviewOnly) {
      if (withExtendedCols) {
        query = query
          .or(
            `category.eq.Uncategorised,category.is.null,category_confidence.lt.${LOW_CONFIDENCE_THRESHOLD}`
          )
          .order('category_confidence', { ascending: true, nullsFirst: true })
          .order('name', { ascending: true });
      } else {
        query = query
          .or('category.eq.Uncategorised,category.is.null')
          .order('name', { ascending: true });
      }
    } else {
      query = query.order('name', { ascending: true });
    }

    const from = (page - 1) * pageSize;
    return query.range(from, from + pageSize - 1);
  };

  let res = await runQuery(true);
  if (res.error && /column .* does not exist/i.test(res.error.message)) {
    res = await runQuery(false);
  }

  if (res.error) {
    return logAndSanitizeError('api/admin/products:get', res.error, 'Unable to load products.');
  }

  // Compute global image coverage counts ("X of Y products have images") safely
  const [totalRes, withImgRes] = await Promise.all([
    supabase.from('products').select('id', { count: 'exact', head: true }),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .not('image_url', 'is', null),
  ]);

  const totalProducts = Number(totalRes.count ?? res.count ?? 0);
  const withImageCount =
    withImgRes.error && /column .* does not exist/i.test(withImgRes.error.message)
      ? 0
      : Number(withImgRes.count ?? 0);

  return NextResponse.json(
    {
      products: res.data || [],
      totalCount: res.count || 0,
      page,
      pageSize,
      imageStats: {
        withImageCount,
        totalProducts,
      },
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = createProductSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid product payload' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const name = toTitleCase(sanitizeImportedText(d.name));
  const company = d.company ? toTitleCase(sanitizeImportedText(d.company)) : null;
  const pack = d.pack ? sanitizeImportedText(d.pack).toUpperCase() : null;
  const rawCategory = d.category?.trim() || null;

  const isKnownCat =
    rawCategory && ALL_CATEGORY_NAMES.includes(rawCategory as (typeof ALL_CATEGORY_NAMES)[number]);
  const auto = !rawCategory ? classifyProduct({ name, pack, company }) : null;

  const finalCategory = rawCategory ? (isKnownCat ? rawCategory : rawCategory) : auto!.category;
  const categorySource = rawCategory ? 'manual' : 'rule';
  const categoryConfidence = rawCategory ? 1 : auto!.confidence;
  const categoryReviewReason = rawCategory ? null : auto!.reviewReason;

  const supabase = createAdminClient();
  const baseRow = {
    name,
    normalized_name: buildNormalizedName(name),
    company,
    category: finalCategory,
    pack,
    hsn: d.hsn ? sanitizeImportedText(d.hsn) : null,
    mrp: d.mrp ?? null,
    rate: d.rate,
    gst_percent: d.gst_percent,
    stock_status: d.stock_status,
    active: d.active,
    source_files: ['admin_manual'],
  };

  let res = await supabase
    .from('products')
    .insert({
      ...baseRow,
      legacy_category: finalCategory,
      category_source: categorySource,
      category_confidence: categoryConfidence,
      category_review_reason: categoryReviewReason,
    })
    .select('*')
    .single();

  if (res.error && /column .* does not exist/i.test(res.error.message)) {
    res = await supabase.from('products').insert(baseRow).select('*').single();
  }

  if (res.error) {
    return logAndSanitizeError('api/admin/products:post', res.error, 'Unable to create product.');
  }
  return NextResponse.json({ product: res.data }, { status: 201 });
}
