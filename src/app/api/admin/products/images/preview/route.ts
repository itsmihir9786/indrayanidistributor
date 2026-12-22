import { NextResponse } from 'next/server';
import sharp from 'sharp';
import { extractBulkImageEntries } from '@/lib/images/bulk-parse';
import { matchFilenameToProducts, type MatchableProduct } from '@/lib/images/match';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

async function makeTinyPreviewDataUrl(
  buf: Buffer,
  detectedFormat: 'jpeg' | 'png' | 'webp' | 'heic'
): Promise<string> {
  const render = async (input: Buffer) => {
    const out = await sharp(input, { failOn: 'error' })
      .rotate()
      .resize(96, 96, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 65 })
      .toBuffer();
    return `data:image/webp;base64,${out.toString('base64')}`;
  };

  try {
    return await render(buf);
  } catch {
    if (detectedFormat === 'heic') {
      const heicConvert = (await import('heic-convert')).default;
      const converted = await heicConvert({ buffer: buf, format: 'PNG' });
      return render(Buffer.from(converted));
    }
    throw new Error('Preview render failed');
  }
}

async function fetchAllMatchableProducts(): Promise<MatchableProduct[]> {
  const supabase = createAdminClient();
  const pageSize = 1000;
  let from = 0;
  const all: MatchableProduct[] = [];
  let includeImageCols = true;

  while (true) {
    const cols = includeImageCols
      ? 'id, name, normalized_name, company, pack, image_url, image_source'
      : 'id, name, normalized_name, company, pack';
    const { data, error } = await supabase
      .from('products')
      .select(cols)
      .order('name', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      if (includeImageCols && /column .* does not exist/i.test(error.message)) {
        includeImageCols = false;
        continue;
      }
      throw error;
    }

    const batch = (data || []) as unknown as MatchableProduct[];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return all;
}

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit(`admin-img-preview:${admin.id}:${getClientIp(request)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many preview requests. Please wait a minute.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'Invalid upload payload.' }, { status: 400 });
  }

  try {
    const [{ entries, rejected }, products] = await Promise.all([
      extractBulkImageEntries(formData),
      fetchAllMatchableProducts(),
    ]);

    const items = await Promise.all(
      entries.map(async (entry) => {
        const match = matchFilenameToProducts(entry.filename, products, 5);
        let previewDataUrl: string | null = null;
        try {
          previewDataUrl = await makeTinyPreviewDataUrl(entry.buffer, entry.detectedFormat);
        } catch {
          previewDataUrl = null;
        }

        const autoCandidate = match.autoMatchedProductId
          ? match.topCandidates.find((c) => c.productId === match.autoMatchedProductId) || null
          : null;

        return {
          fileKey: entry.fileKey,
          filename: entry.filename,
          sizeBytes: entry.sizeBytes,
          previewDataUrl,
          cleanQuery: match.cleanQuery,
          autoMatchedProductId: match.autoMatchedProductId,
          confidence: match.confidence,
          topCandidates: match.topCandidates,
          blockedByManual: Boolean(autoCandidate?.isExistingManual),
        };
      })
    );

    return NextResponse.json(
      {
        items,
        rejectedFiles: rejected,
        totalValid: items.length,
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/products/images/preview:post',
      err,
      'Failed to analyze uploaded images.'
    );
  }
}
