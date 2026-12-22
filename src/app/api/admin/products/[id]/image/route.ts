import { NextResponse } from 'next/server';
import {
  buildProductImagePaths,
  extractBucketObjectPathFromPublicUrl,
  processProductImage,
  PRODUCT_IMAGES_BUCKET,
  uploadProductImagePair,
  validateImageFile,
} from '@/lib/images/process';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit(`admin-product-image:${admin.id}:${getClientIp(request)}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many image uploads. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return NextResponse.json({ error: 'Invalid upload form payload.' }, { status: 400 });
  }

  const file = formData.get('file');
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Please choose an image file to upload.' }, { status: 400 });
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const validation = validateImageFile({
    name: file.name,
    mimeType: file.type,
    buffer,
  });
  if (!validation.valid) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = createAdminClient();

  try {
    const prodRes = await supabase
      .from('products')
      .select('id, name, image_url, image_thumb_url, image_source')
      .eq('id', id)
      .maybeSingle();

    if (prodRes.error) {
      if (/column .* does not exist/i.test(prodRes.error.message)) {
        return NextResponse.json(
          { error: 'Image columns are missing in database. Run migration 0006_product_images.sql first.' },
          { status: 500 }
        );
      }
      throw prodRes.error;
    }

    if (!prodRes.data) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const processed = await processProductImage(buffer, validation.detectedFormat);
    const { imageUrl, imageThumbUrl } = await uploadProductImagePair({
      supabase,
      productName: prodRes.data.name,
      productId: prodRes.data.id,
      processed,
    });

    const { mainPath, thumbPath } = buildProductImagePaths(prodRes.data.name, prodRes.data.id);
    const stalePaths: string[] = [];
    const oldMain = extractBucketObjectPathFromPublicUrl(prodRes.data.image_url);
    const oldThumb = extractBucketObjectPathFromPublicUrl(prodRes.data.image_thumb_url);
    if (oldMain && oldMain !== mainPath) stalePaths.push(oldMain);
    if (oldThumb && oldThumb !== thumbPath) stalePaths.push(oldThumb);
    if (stalePaths.length > 0) {
      await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove(stalePaths).catch(() => {});
    }

    const updateRes = await supabase
      .from('products')
      .update({
        image_url: imageUrl,
        image_thumb_url: imageThumbUrl,
        image_source: 'manual',
        image_updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateRes.error) {
      throw updateRes.error;
    }

    return NextResponse.json(
      { product: updateRes.data },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/products/[id]/image:post',
      err,
      'Failed to process and save product image.'
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const rl = checkRateLimit(`admin-product-image:${admin.id}:${getClientIp(request)}`, 40, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many requests. Please wait a minute and try again.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const { id } = await context.params;
  const supabase = createAdminClient();

  try {
    const prodRes = await supabase
      .from('products')
      .select('id, image_url, image_thumb_url')
      .eq('id', id)
      .maybeSingle();

    if (prodRes.error) {
      if (/column .* does not exist/i.test(prodRes.error.message)) {
        return NextResponse.json(
          { error: 'Image columns are missing in database. Run migration 0006_product_images.sql first.' },
          { status: 500 }
        );
      }
      throw prodRes.error;
    }

    if (!prodRes.data) {
      return NextResponse.json({ error: 'Product not found.' }, { status: 404 });
    }

    const pathsToRemove = [
      extractBucketObjectPathFromPublicUrl(prodRes.data.image_url),
      extractBucketObjectPathFromPublicUrl(prodRes.data.image_thumb_url),
    ].filter((p): p is string => Boolean(p));

    if (pathsToRemove.length > 0) {
      await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove(pathsToRemove).catch(() => {});
    }

    const updateRes = await supabase
      .from('products')
      .update({
        image_url: null,
        image_thumb_url: null,
        image_source: null,
        image_updated_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (updateRes.error) {
      throw updateRes.error;
    }

    return NextResponse.json(
      { product: updateRes.data },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/products/[id]/image:delete',
      err,
      'Failed to remove product image.'
    );
  }
}
