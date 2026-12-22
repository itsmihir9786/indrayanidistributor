import { beforeEach, describe, expect, it, vi } from 'vitest';
import sharp from 'sharp';
import {
  buildProductImagePaths,
  canOverwriteProductImage,
  MAX_IMAGE_BYTES,
  processProductImage,
  validateImageFile,
} from '../process';
import { matchFilenameToProducts } from '../match';

const ORIGINAL_ENV = { ...process.env };

describe('Product Image Processing, Security & Bulk Matching', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  it('validates image format, 8 MB size limit, and rejects disguised executables or scripts', async () => {
    const validPng = await sharp({
      create: { width: 120, height: 80, channels: 3, background: { r: 20, g: 140, b: 130 } },
    })
      .png()
      .toBuffer();

    expect(
      validateImageFile({ name: 'dolo-650.png', mimeType: 'image/png', buffer: validPng }).valid
    ).toBe(true);

    // Reject disallowed extensions
    expect(
      validateImageFile({ name: 'payload.exe', mimeType: 'application/octet-stream', buffer: validPng }).valid
    ).toBe(false);
    expect(
      validateImageFile({ name: 'vector.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg></svg>') }).valid
    ).toBe(false);

    // Reject disguised EXE ("MZ") or SVG renamed to .jpg
    const fakeExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(
      validateImageFile({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: fakeExe }).valid
    ).toBe(false);

    const fakeSvg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');
    expect(
      validateImageFile({ name: 'photo.png', mimeType: 'image/png', buffer: fakeSvg }).valid
    ).toBe(false);

    // Reject files > 8 MB
    const oversized = Buffer.alloc(MAX_IMAGE_BYTES + 1, 0xff);
    oversized[0] = 0xff;
    oversized[1] = 0xd8;
    oversized[2] = 0xff;
    const sizeRes = validateImageFile({
      name: 'huge.jpg',
      mimeType: 'image/jpeg',
      buffer: oversized,
    });
    expect(sizeRes.valid).toBe(false);
    expect(sizeRes.error).toMatch(/8 MB/i);
  });

  it('auto-rotates from EXIF, strips metadata, converts to 900px/200px WebP, and builds safe filenames', async () => {
    // Portrait-after-EXIF-rotation test: 1600x800 with orientation=6 (90deg CW -> 800x1600 -> scaled max 900px long side -> 450x900)
    const jpegWithExif = await sharp({
      create: { width: 1600, height: 800, channels: 3, background: { r: 15, g: 118, b: 110 } },
    })
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();

    const processed = await processProductImage(jpegWithExif, 'jpeg');
    expect(Math.max(processed.width, processed.height)).toBe(900);
    expect(processed.height).toBeGreaterThan(processed.width); // rotated!
    expect(Math.max(processed.thumbWidth, processed.thumbHeight)).toBe(200);

    const mainMeta = await sharp(processed.mainBuffer).metadata();
    expect(mainMeta.format).toBe('webp');
    expect(mainMeta.exif).toBeUndefined();

    const paths = buildProductImagePaths('DOLO 650 TAB (Micro Labs)', '550e8400-e29b-41d4-a716-446655440000');
    expect(paths.mainPath).toBe('dolo-650-tab-micro-labs-550e8400.webp');
    expect(paths.thumbPath).toBe('thumbs/dolo-650-tab-micro-labs-550e8400.webp');
  });

  it('enforces bulk matching thresholds and avoids auto-selecting ambiguous matches', () => {
    const products = [
      { id: 'p-dolo', name: 'DOLO 650 TAB', company: 'Micro Labs', pack: '15S' },
      { id: 'p-amox250', name: 'AMOX 250MG CAPS', company: 'Cipla', pack: '10S' },
      { id: 'p-amox500', name: 'AMOX 500MG CAPS', company: 'Cipla', pack: '10S' },
      { id: 'p-pan', name: 'PANTOPRAZOLE 40 TAB', company: 'Alkem', pack: '15S' },
    ];

    const doloMatch = matchFilenameToProducts('Dolo 650.jpg', products);
    expect(doloMatch.autoMatchedProductId).toBe('p-dolo');
    expect(doloMatch.confidence).toBeGreaterThanOrEqual(0.85);

    const ambiguousMatch = matchFilenameToProducts('Amox.jpg', products);
    expect(ambiguousMatch.autoMatchedProductId).toBeNull();
    expect(ambiguousMatch.topCandidates.length).toBeGreaterThanOrEqual(2);

    const noMatch = matchFilenameToProducts('IMG_9999.jpg', products);
    expect(noMatch.autoMatchedProductId).toBeNull();
    expect(noMatch.confidence).toBe(0);
  });

  it('never overwrites existing manual images in bulk commit unless replaceExisting is true, and requires admin auth', async () => {
    expect(canOverwriteProductImage({ image_url: 'https://x/a.webp', image_source: 'manual' })).toBe(false);
    expect(
      canOverwriteProductImage(
        { image_url: 'https://x/a.webp', image_source: 'manual' },
        { replaceExisting: true }
      )
    ).toBe(true);
    expect(
      canOverwriteProductImage(
        { image_url: 'https://x/a.webp', image_source: 'manual' },
        { isDirectManualEdit: true }
      )
    ).toBe(true);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

    let authUser: { id: string; email: string } | null = null;
    const updatedProductIds: string[] = [];

    vi.doMock('@/lib/supabase/server', () => ({
      getAuthenticatedAdmin: async () => authUser,
    }));
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        storage: {
          getBucket: async () => ({ data: { id: 'product-images' }, error: null }),
          from: () => ({
            upload: async () => ({ error: null }),
            getPublicUrl: (p: string) => ({
              data: { publicUrl: `https://example.supabase.co/storage/v1/object/public/product-images/${p}` },
            }),
          }),
        },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  id: '550e8400-e29b-41d4-a716-446655440000',
                  name: 'DOLO 650 TAB',
                  image_url: 'https://example.supabase.co/storage/v1/object/public/product-images/existing.webp',
                  image_source: 'manual',
                },
                error: null,
              }),
            }),
          }),
          update: () => ({
            eq: async (_col: string, id: string) => {
              updatedProductIds.push(id);
              return { error: null };
            },
          }),
        }),
      }),
    }));

    const { POST: singlePost } = await import('@/app/api/admin/products/[id]/image/route');
    const { POST: commitPost } = await import('@/app/api/admin/products/images/commit/route');

    const tinyPng = await sharp({
      create: { width: 30, height: 30, channels: 3, background: { r: 10, g: 120, b: 100 } },
    })
      .png()
      .toBuffer();

    const makeFileForm = (replaceExisting: boolean) => {
      const fd = new FormData();
      fd.append('files', new File([new Uint8Array(tinyPng)], 'Dolo 650.png', { type: 'image/png' }));
      fd.append(
        'manifest',
        JSON.stringify({
          replaceExisting,
          assignments: [
            {
              fileKey: 'Dolo 650.png',
              productId: '550e8400-e29b-41d4-a716-446655440000',
            },
          ],
        })
      );
      return fd;
    };

    // Unauthenticated requests blocked
    const singleFd = new FormData();
    singleFd.append('file', new File([new Uint8Array(tinyPng)], 'Dolo 650.png', { type: 'image/png' }));
    const unauthRes = await singlePost(
      new Request('http://localhost:3000/api/admin/products/1/image', { method: 'POST', body: singleFd }),
      { params: Promise.resolve({ id: '550e8400-e29b-41d4-a716-446655440000' }) }
    );
    expect(unauthRes.status).toBe(401);

    // Authenticated commit WITHOUT replaceExisting protects manual image
    authUser = { id: 'admin-1', email: 'admin@example.com' };
    const safeRes = await commitPost(
      new Request('http://localhost:3000/api/admin/products/images/commit', {
        method: 'POST',
        body: makeFileForm(false),
      })
    );
    expect(safeRes.status).toBe(200);
    const safeJson = await safeRes.json();
    expect(safeJson.summary.skippedManualCount).toBe(1);
    expect(safeJson.summary.uploadedCount).toBe(0);
    expect(updatedProductIds).toHaveLength(0);

    // Authenticated commit WITH replaceExisting replaces it cleanly
    const forceRes = await commitPost(
      new Request('http://localhost:3000/api/admin/products/images/commit', {
        method: 'POST',
        body: makeFileForm(true),
      })
    );
    expect(forceRes.status).toBe(200);
    const forceJson = await forceRes.json();
    expect(forceJson.summary.uploadedCount).toBe(1);
    expect(updatedProductIds).toEqual(['550e8400-e29b-41d4-a716-446655440000']);
  });
});
