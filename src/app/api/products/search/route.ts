import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getBuyerSessionFromCookies } from '@/lib/auth/buyer-session';
import { searchProductsPublic } from '@/lib/products/search';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';

export const dynamic = 'force-dynamic';

const searchSchema = z.object({
  q: z.string().trim().max(100).optional().default(''),
  company: z.string().trim().max(100).optional().default(''),
  category: z.string().trim().max(120).optional().default(''),
  stock: z.enum(['', 'in_stock', 'limited', 'out_of_stock']).optional().default(''),
  hideOutOfStock: z.enum(['true', 'false', '1', '0', '']).optional().default(''),
  sort: z
    .enum(['relevance', 'name_asc', 'name_desc', 'rate_asc', 'rate_desc'])
    .optional()
    .default('relevance'),
  page: z.coerce.number().int().min(1).max(1000).optional().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).optional().default(40),
});

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`product-search:${ip}`, 90, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = searchSchema.safeParse({
    q: searchParams.get('q') || '',
    company: searchParams.get('company') || '',
    category: searchParams.get('category') || '',
    stock: searchParams.get('stock') || '',
    hideOutOfStock: searchParams.get('hideOutOfStock') || '',
    sort: searchParams.get('sort') || 'relevance',
    page: searchParams.get('page') || 1,
    pageSize: searchParams.get('pageSize') || 40,
  });

  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid search parameters' }, { status: 400 });
  }

  try {
    const session = await getBuyerSessionFromCookies();
    const result = await searchProductsPublic({
      query: parsed.data.q,
      company: parsed.data.company,
      category: parsed.data.category,
      stock: parsed.data.stock,
      hideOutOfStock:
        parsed.data.hideOutOfStock === 'true' || parsed.data.hideOutOfStock === '1',
      sort: parsed.data.sort,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
      isVerifiedBuyer: Boolean(session),
    });
    return NextResponse.json(result);
  } catch (err) {
    return logAndSanitizeError(
      'api/products/search',
      err,
      'Catalogue is temporarily unavailable. Please try again shortly.'
    );
  }
}
