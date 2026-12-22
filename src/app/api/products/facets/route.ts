import { NextResponse } from 'next/server';
import { getProductFacets } from '@/lib/products/search';
import { logAndSanitizeError } from '@/lib/security/safe-error';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const category = new URL(request.url).searchParams.get('category') || '';
    const facets = await getProductFacets(category);
    return NextResponse.json(facets);
  } catch (err) {
    return logAndSanitizeError(
      'api/products/facets',
      err,
      'Unable to load product filters right now.'
    );
  }
}
