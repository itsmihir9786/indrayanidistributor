import JSZip from 'jszip';
import {
  MAX_IMAGE_BYTES,
  validateImageFile,
} from '@/lib/images/process';

export const MAX_BULK_IMAGE_COUNT = 100;
export const MAX_ZIP_BYTES = 80 * 1024 * 1024; // 80 MB

export interface ParsedBulkImageEntry {
  fileKey: string;
  filename: string;
  mimeType: string | null;
  buffer: Buffer;
  detectedFormat: 'jpeg' | 'png' | 'webp' | 'heic';
  sizeBytes: number;
}

export interface RejectedBulkEntry {
  filename: string;
  reason: string;
}

function isZipFilename(name: string): boolean {
  return name.toLowerCase().endsWith('.zip');
}

function sanitizeZipEntryName(rawName: string): string {
  return rawName.replace(/\\/g, '/').replace(/^\/+/, '');
}

export async function extractBulkImageEntries(formData: FormData): Promise<{
  entries: ParsedBulkImageEntry[];
  rejected: RejectedBulkEntry[];
}> {
  const entries: ParsedBulkImageEntry[] = [];
  const rejected: RejectedBulkEntry[] = [];
  const uploaded = formData.getAll('files');
  const singleZip = formData.get('zip');

  const allFiles: File[] = [];
  for (const f of uploaded) {
    if (f instanceof File) allFiles.push(f);
  }
  if (singleZip instanceof File) {
    allFiles.push(singleZip);
  }

  for (const file of allFiles) {
    if (entries.length >= MAX_BULK_IMAGE_COUNT) {
      rejected.push({
        filename: file.name,
        reason: `Maximum ${MAX_BULK_IMAGE_COUNT} images allowed per batch.`,
      });
      continue;
    }

    if (isZipFilename(file.name)) {
      if (file.size > MAX_ZIP_BYTES) {
        rejected.push({
          filename: file.name,
          reason: 'ZIP archive exceeds 80 MB limit.',
        });
        continue;
      }

      const zipBuf = Buffer.from(await file.arrayBuffer());
      let zip: JSZip;
      try {
        zip = await JSZip.loadAsync(zipBuf);
      } catch {
        rejected.push({ filename: file.name, reason: 'Invalid or corrupted ZIP archive.' });
        continue;
      }

      const zipEntries = Object.values(zip.files);
      for (const ze of zipEntries) {
        if (ze.dir) continue;
        const cleanEntry = sanitizeZipEntryName(ze.name);
        const baseName = cleanEntry.split('/').pop() || '';
        if (
          !baseName ||
          cleanEntry.startsWith('__MACOSX/') ||
          baseName.startsWith('.') ||
          cleanEntry.includes('..')
        ) {
          continue;
        }

        if (entries.length >= MAX_BULK_IMAGE_COUNT) {
          rejected.push({
            filename: baseName,
            reason: `Skipped because batch limit (${MAX_BULK_IMAGE_COUNT} images) was reached.`,
          });
          continue;
        }

        const uncompressed = Buffer.from(await ze.async('nodebuffer'));
        if (uncompressed.length > MAX_IMAGE_BYTES) {
          rejected.push({
            filename: baseName,
            reason: 'Image inside ZIP exceeds the 8 MB limit.',
          });
          continue;
        }

        const check = validateImageFile({
          name: baseName,
          mimeType: null,
          buffer: uncompressed,
        });
        if (!check.valid || !check.detectedFormat) {
          rejected.push({
            filename: baseName,
            reason: check.error || 'Unsupported file inside ZIP.',
          });
          continue;
        }

        entries.push({
          fileKey: `${file.name}::${cleanEntry}`,
          filename: baseName,
          mimeType: null,
          buffer: uncompressed,
          detectedFormat: check.detectedFormat,
          sizeBytes: uncompressed.length,
        });
      }
      continue;
    }

    const buf = Buffer.from(await file.arrayBuffer());
    const check = validateImageFile({
      name: file.name,
      mimeType: file.type,
      buffer: buf,
    });
    if (!check.valid || !check.detectedFormat) {
      rejected.push({
        filename: file.name,
        reason: check.error || 'Unsupported file.',
      });
      continue;
    }

    entries.push({
      fileKey: file.name,
      filename: file.name.split(/[\\/]/).pop() || file.name,
      mimeType: file.type || null,
      buffer: buf,
      detectedFormat: check.detectedFormat,
      sizeBytes: buf.length,
    });
  }

  return { entries, rejected };
}
