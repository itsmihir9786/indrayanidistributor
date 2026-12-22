import { NextResponse } from 'next/server';
import { z } from 'zod';
import { extractBulkImageEntries } from '@/lib/images/bulk-parse';
import {
  canOverwriteProductImage,
  processProductImage,
  uploadProductImagePair,
} from '@/lib/images/process';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

const commitManifestSchema = z.object({
  replaceExisting: z.boolean().default(false),
  assignments: z
    .array(
      z.object({
        fileKey: z.string().min(1).max(400),
        productId: z.string().uuid().nullable(),
      })
    )
    .max(100),
});

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit(`admin-img-commit:${admin.id}:${getClientIp(request)}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many bulk image uploads. Please wait a minute.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'Invalid bulk import payload.' }, { status: 400 });
  }

  const manifestRaw = formData.get('manifest');
  if (typeof manifestRaw !== 'string') {
    return NextResponse.json({ error: 'Missing import manifest.' }, { status: 400 });
  }

  let parsedManifest: z.infer<typeof commitManifestSchema>;
  try {
    const json = JSON.parse(manifestRaw);
    const check = commitManifestSchema.safeParse(json);
    if (!check.success) {
      return NextResponse.json({ error: 'Invalid import manifest.' }, { status: 400 });
    }
    parsedManifest = check.data;
  } catch {
    return NextResponse.json({ error: 'Malformed import manifest.' }, { status: 400 });
  }

  const supabase = createAdminClient();

  try {
    const { entries, rejected } = await extractBulkImageEntries(formData);
    const entryMap = new Map(entries.map((e) => [e.fileKey, e]));

    let uploadedCount = 0;
    let skippedManualCount = 0;
    let skippedUnassignedCount = 0;
    let failedCount = rejected.length;
    const errors: { filename: string; message: string }[] = rejected.map((r) => ({
      filename: r.filename,
      message: r.reason,
    }));

    const seenProductIds = new Set<string>();

    for (const item of parsedManifest.assignments) {
      if (!item.productId) {
        skippedUnassignedCount++;
        continue;
      }

      if (seenProductIds.has(item.productId)) {
        skippedUnassignedCount++;
        errors.push({
          filename: item.fileKey,
          message: 'Skipped duplicate assignment to the same product in one batch.',
        });
        continue;
      }

      const entry = entryMap.get(item.fileKey);
      if (!entry) {
        failedCount++;
        errors.push({
          filename: item.fileKey,
          message: 'Uploaded file was missing or rejected validation.',
        });
        continue;
      }

      const prodRes = await supabase
        .from('products')
        .select('id, name, image_url, image_source')
        .eq('id', item.productId)
        .maybeSingle();

      if (prodRes.error) {
        if (/column .* does not exist/i.test(prodRes.error.message)) {
          return NextResponse.json(
            { error: 'Image columns are missing in database. Run migration 0006_product_images.sql first.' },
            { status: 500 }
          );
        }
        failedCount++;
        errors.push({ filename: entry.filename, message: 'Failed looking up product.' });
        continue;
      }

      if (!prodRes.data) {
        failedCount++;
        errors.push({ filename: entry.filename, message: 'Target product no longer exists.' });
        continue;
      }

      const allowed = canOverwriteProductImage(prodRes.data, {
        isDirectManualEdit: false,
        replaceExisting: parsedManifest.replaceExisting,
      });

      if (!allowed) {
        skippedManualCount++;
        continue;
      }

      try {
        const processed = await processProductImage(entry.buffer, entry.detectedFormat);
        const { imageUrl, imageThumbUrl } = await uploadProductImagePair({
          supabase,
          productName: prodRes.data.name,
          productId: prodRes.data.id,
          processed,
        });

        const upd = await supabase
          .from('products')
          .update({
            image_url: imageUrl,
            image_thumb_url: imageThumbUrl,
            image_source: 'bulk',
            image_updated_at: new Date().toISOString(),
          })
          .eq('id', prodRes.data.id);

        if (upd.error) {
          throw upd.error;
        }

        seenProductIds.add(item.productId);
        uploadedCount++;
      } catch {
        failedCount++;
        errors.push({
          filename: entry.filename,
          message: 'Failed processing or uploading image.',
        });
      }
    }

    return NextResponse.json(
      {
        summary: {
          uploadedCount,
          skippedManualCount,
          skippedUnassignedCount,
          failedCount,
          errors,
        },
      },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/products/images/commit:post',
      err,
      'Bulk image import failed.'
    );
  }
}
