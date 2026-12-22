import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const BRAND_DIR = path.join(ROOT, 'public', 'brand');
const SOURCE_PATH = path.join(BRAND_DIR, 'logo-source.png');

function buildIcoBuffer(pngBuffers) {
  // ICONDIR (6 bytes) + ICONDIRENTRY (16 bytes each) + PNG payloads
  const count = pngBuffers.length;
  const headerSize = 6 + count * 16;
  const entries = [];
  let offset = headerSize;

  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (icon)
  header.writeUInt16LE(count, 4);

  for (const { size, buf } of pngBuffers) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(size >= 256 ? 0 : size, 0);
    entry.writeUInt8(size >= 256 ? 0 : size, 1);
    entry.writeUInt8(0, 2); // palette
    entry.writeUInt8(0, 3); // reserved
    entry.writeUInt16LE(1, 4); // planes
    entry.writeUInt16LE(32, 6); // bpp
    entry.writeUInt32LE(buf.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += buf.length;
  }

  return Buffer.concat([header, ...entries, ...pngBuffers.map((p) => p.buf)]);
}

async function main() {
  await fs.mkdir(BRAND_DIR, { recursive: true });

  const trimmedBuf = await sharp(SOURCE_PATH).trim({ threshold: 18 }).png().toBuffer();
  const trimmedMeta = await sharp(trimmedBuf).metadata();
  const rawCorner = await sharp(trimmedBuf).raw().toBuffer({ resolveWithObject: true });
  const sampleOffset = (12 * rawCorner.info.width + 12) * rawCorner.info.channels;
  const bgColor = {
    r: rawCorner.data[sampleOffset] ?? 116,
    g: rawCorner.data[sampleOffset + 1] ?? 201,
    b: rawCorner.data[sampleOffset + 2] ?? 241,
    alpha: 1,
  };

  console.log('Trimmed logo:', trimmedMeta.width, 'x', trimmedMeta.height, 'bg:', bgColor);

  // 1. Header logo (retina WebP, max width 320px) + clean print PNG
  await sharp(trimmedBuf)
    .resize({ width: 320, withoutEnlargement: false, kernel: sharp.kernel.lanczos3 })
    .webp({ quality: 92 })
    .toFile(path.join(BRAND_DIR, 'logo-header.webp'));

  await sharp(trimmedBuf)
    .png({ compressionLevel: 9 })
    .toFile(path.join(BRAND_DIR, 'logo-print.png'));

  // 2. Watermark WebP (840px wide, light optimized WebP < 80 KB)
  const watermarkPath = path.join(BRAND_DIR, 'logo-watermark.webp');
  await sharp(trimmedBuf)
    .resize({ width: 840, kernel: sharp.kernel.lanczos3 })
    .webp({ quality: 78 })
    .toFile(watermarkPath);

  const wmStat = await fs.stat(watermarkPath);
  if (wmStat.size > 80 * 1024) {
    throw new Error(`Watermark size ${wmStat.size} exceeds 80 KB limit`);
  }

  // 3. Square icons (512, 192, 180, 32, 16) matching brand sky-blue card color
  const makeSquareIcon = async (size, outFile) => {
    const innerW = Math.round(size * 0.86);
    const resizedLogo = await sharp(trimmedBuf)
      .resize({ width: innerW, height: innerW, fit: 'inside', kernel: sharp.kernel.lanczos3 })
      .png()
      .toBuffer();

    const radius = Math.max(2, Math.round(size * 0.16));
    const roundedMask = Buffer.from(
      `<svg width="${size}" height="${size}"><rect x="0" y="0" width="${size}" height="${size}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`
    );

    const base = await sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: bgColor,
      },
    })
      .composite([{ input: resizedLogo, gravity: 'center' }])
      .png()
      .toBuffer();

    const masked = await sharp(base)
      .composite([{ input: roundedMask, blend: 'dest-in' }])
      .png({ compressionLevel: 9 })
      .toBuffer();

    if (outFile) {
      await fs.writeFile(outFile, masked);
    }
    return masked;
  };

  await makeSquareIcon(512, path.join(BRAND_DIR, 'icon-512.png'));
  const icon192 = await makeSquareIcon(192, path.join(ROOT, 'src', 'app', 'icon.png'));
  const apple180 = await makeSquareIcon(180, path.join(BRAND_DIR, 'apple-touch-icon.png'));
  await fs.writeFile(path.join(ROOT, 'src', 'app', 'apple-icon.png'), apple180);
  const fav32 = await makeSquareIcon(32, path.join(BRAND_DIR, 'favicon-32.png'));
  const fav16 = await makeSquareIcon(16, path.join(BRAND_DIR, 'favicon-16.png'));

  const icoBuf = buildIcoBuffer([
    { size: 16, buf: fav16 },
    { size: 32, buf: fav32 },
  ]);
  await fs.writeFile(path.join(ROOT, 'public', 'favicon.ico'), icoBuf);

  // 4. Open Graph 1200x630 image with crisp logo on clean backdrop
  const ogLogo = await sharp(trimmedBuf)
    .resize({ width: 520, kernel: sharp.kernel.lanczos3 })
    .png()
    .toBuffer();

  const ogBgSvg = Buffer.from(`
    <svg width="1200" height="630" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f8fafc"/>
          <stop offset="55%" stop-color="#f0fdfa"/>
          <stop offset="100%" stop-color="#e0f2fe"/>
        </linearGradient>
      </defs>
      <rect width="1200" height="630" fill="url(#bg)"/>
      <rect x="44" y="44" width="1112" height="542" rx="28" fill="#ffffff" stroke="#cbd5e1" stroke-width="2"/>
      <rect x="44" y="44" width="1112" height="12" rx="6" fill="#0d9488"/>
      <text x="600" y="458" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="34" font-weight="800" fill="#0f172a">
        B2B Pharmaceutical &amp; Surgical Wholesale Ordering Portal
      </text>
      <text x="600" y="508" text-anchor="middle" font-family="system-ui, -apple-system, Segoe UI, sans-serif" font-size="24" font-weight="600" fill="#0f766e">
        www.indrayanidistributors.com · Medical Shops, Hospitals &amp; Clinics
      </text>
    </svg>
  `);

  await sharp(ogBgSvg)
    .composite([{ input: ogLogo, left: 340, top: 105 }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(BRAND_DIR, 'og-image.png'));

  console.log('Generated brand assets successfully.');
  console.log('icon192 bytes:', icon192.length, 'watermark bytes:', wmStat.size);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
