import type { SupabaseClient } from '@supabase/supabase-js';
import sharp from 'sharp';
import type { ImageSource } from '@/lib/supabase/types';

export const PRODUCT_IMAGES_BUCKET = 'product-images';
export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAIN_MAX_SIDE = 900;
export const THUMB_MAX_SIDE = 200;

export const ALLOWED_IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'webp',
  'heic',
  'heif',
]);

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export interface ImageValidationResult {
  valid: boolean;
  error?: string;
  detectedFormat?: 'jpeg' | 'png' | 'webp' | 'heic';
}

export interface ProcessedProductImage {
  mainBuffer: Buffer;
  thumbBuffer: Buffer;
  width: number;
  height: number;
  thumbWidth: number;
  thumbHeight: number;
}

function getExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() || '';
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return '';
  return base.slice(dot + 1).toLowerCase();
}

function detectImageFormatFromMagicBytes(
  buf: Buffer
): 'jpeg' | 'png' | 'webp' | 'heic' | null {
  if (buf.length < 12) return null;

  // Explicitly block disguised scripts/markup/executables
  const headAscii = buf.subarray(0, Math.min(buf.length, 64)).toString('utf8').trimStart().toLowerCase();
  if (
    headAscii.startsWith('<svg') ||
    headAscii.startsWith('<html') ||
    headAscii.startsWith('<!doctype') ||
    headAscii.startsWith('<?xml') ||
    headAscii.startsWith('<?php') ||
    headAscii.startsWith('#!')
  ) {
    return null;
  }
  // Block Windows PE/EXE ("MZ"), ELF, Zip ("PK")
  if (
    (buf[0] === 0x4d && buf[1] === 0x5a) ||
    (buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) ||
    (buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04)
  ) {
    return null;
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }

  // WebP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }

  // HEIC/HEIF ISO BMFF: ....ftyp(heic|heix|hevc|hevx|mif1|msf1)
  if (buf.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buf.subarray(8, 12).toString('ascii').toLowerCase();
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) {
      return 'heic';
    }
  }

  return null;
}

export function validateImageFile(input: {
  name: string;
  mimeType?: string | null;
  buffer: Buffer;
}): ImageValidationResult {
  if (!input.buffer || input.buffer.length === 0) {
    return { valid: false, error: 'Image file is empty.' };
  }

  if (input.buffer.length > MAX_IMAGE_BYTES) {
    return {
      valid: false,
      error: 'Image exceeds the 8 MB size limit. Please choose a smaller file.',
    };
  }

  const ext = getExtension(input.name);
  if (!ext || !ALLOWED_IMAGE_EXTENSIONS.has(ext)) {
    return {
      valid: false,
      error: 'Unsupported file format. Only JPG, PNG, WebP, and HEIC images up to 8 MB are allowed.',
    };
  }

  const mime = (input.mimeType || '').trim().toLowerCase();
  if (mime && mime !== 'application/octet-stream' && !ALLOWED_IMAGE_MIME_TYPES.has(mime)) {
    return {
      valid: false,
      error: 'Unsupported file type. Only JPG, PNG, WebP, and HEIC images are allowed.',
    };
  }

  const detectedFormat = detectImageFormatFromMagicBytes(input.buffer);
  if (!detectedFormat) {
    return {
      valid: false,
      error: 'File content is not a valid JPG, PNG, WebP, or HEIC image.',
    };
  }

  return { valid: true, detectedFormat };
}

export async function processProductImage(
  inputBuffer: Buffer,
  detectedFormat?: 'jpeg' | 'png' | 'webp' | 'heic'
): Promise<ProcessedProductImage> {
  let workingBuffer = inputBuffer;

  const convertWithSharp = async (buf: Buffer): Promise<ProcessedProductImage> => {
    // `.rotate()` with no args reads EXIF Orientation and normalizes pixels;
    // omitting `.withMetadata()` strips all EXIF/IPTC/XMP metadata from WebP output.
    const mainResult = await sharp(buf, { failOn: 'error' })
      .rotate()
      .resize(MAIN_MAX_SIDE, MAIN_MAX_SIDE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });

    const thumbResult = await sharp(mainResult.data)
      .resize(THUMB_MAX_SIDE, THUMB_MAX_SIDE, {
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 78 })
      .toBuffer({ resolveWithObject: true });

    return {
      mainBuffer: mainResult.data,
      thumbBuffer: thumbResult.data,
      width: mainResult.info.width,
      height: mainResult.info.height,
      thumbWidth: thumbResult.info.width,
      thumbHeight: thumbResult.info.height,
    };
  };

  try {
    return await convertWithSharp(workingBuffer);
  } catch (err) {
    if (detectedFormat === 'heic') {
      const heicConvert = (await import('heic-convert')).default;
      const converted = await heicConvert({
        buffer: workingBuffer,
        format: 'PNG',
      });
      workingBuffer = Buffer.from(converted);
      return convertWithSharp(workingBuffer);
    }
    throw err;
  }
}

export function slugifyProductName(name: string): string {
  const slug = String(name || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
  return slug || 'product';
}

export function buildProductImagePaths(
  productName: string,
  productId: string
): { mainPath: string; thumbPath: string } {
  const slug = slugifyProductName(productName);
  const shortId = productId.replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toLowerCase() || 'item';
  const fileName = `${slug}-${shortId}.webp`;
  return {
    mainPath: fileName,
    thumbPath: `thumbs/${fileName}`,
  };
}

export function extractBucketObjectPathFromPublicUrl(
  publicUrl: string | null | undefined
): string | null {
  if (!publicUrl) return null;
  const marker = `/storage/v1/object/public/${PRODUCT_IMAGES_BUCKET}/`;
  const idx = publicUrl.indexOf(marker);
  if (idx === -1) return null;
  const after = publicUrl.slice(idx + marker.length).split('?')[0];
  const decoded = decodeURIComponent(after).replace(/^\/+/, '');
  if (!decoded || decoded.includes('..')) return null;
  return decoded;
}

export function canOverwriteProductImage(
  existing: {
    image_url?: string | null;
    image_source?: ImageSource | string | null;
  },
  options: {
    isDirectManualEdit?: boolean;
    replaceExisting?: boolean;
  } = {}
): boolean {
  if (!existing.image_url) return true;
  if (options.isDirectManualEdit) return true;
  if (existing.image_source === 'manual') {
    return Boolean(options.replaceExisting);
  }
  return Boolean(options.replaceExisting);
}

export async function ensureProductImagesBucket(supabase: SupabaseClient): Promise<void> {
  const { data: existing } = await supabase.storage.getBucket(PRODUCT_IMAGES_BUCKET);
  if (existing) return;

  const { error } = await supabase.storage.createBucket(PRODUCT_IMAGES_BUCKET, {
    public: true,
    fileSizeLimit: MAX_IMAGE_BYTES,
    allowedMimeTypes: ['image/webp', 'image/jpeg', 'image/png'],
  });
  if (error && !/already exists/i.test(error.message)) {
    throw new Error(`Storage bucket setup failed: ${error.message}`);
  }
}

export async function uploadProductImagePair(params: {
  supabase: SupabaseClient;
  productName: string;
  productId: string;
  processed: ProcessedProductImage;
}): Promise<{ imageUrl: string; imageThumbUrl: string }> {
  await ensureProductImagesBucket(params.supabase);
  const { mainPath, thumbPath } = buildProductImagePaths(params.productName, params.productId);

  const [mainUpload, thumbUpload] = await Promise.all([
    params.supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .upload(mainPath, params.processed.mainBuffer, {
        contentType: 'image/webp',
        cacheControl: '31536000',
        upsert: true,
      }),
    params.supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .upload(thumbPath, params.processed.thumbBuffer, {
        contentType: 'image/webp',
        cacheControl: '31536000',
        upsert: true,
      }),
  ]);

  if (mainUpload.error) {
    throw new Error(`Image upload failed: ${mainUpload.error.message}`);
  }
  if (thumbUpload.error) {
    throw new Error(`Thumbnail upload failed: ${thumbUpload.error.message}`);
  }

  const version = Date.now();
  const mainPublic = params.supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .getPublicUrl(mainPath).data.publicUrl;
  const thumbPublic = params.supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .getPublicUrl(thumbPath).data.publicUrl;

  return {
    imageUrl: `${mainPublic}?v=${version}`,
    imageThumbUrl: `${thumbPublic}?v=${version}`,
  };
}
