import { z } from 'zod';
import {
  cleanBuyerSheets,
  cleanProductSheets,
  parseWorkbookBuffer,
  suggestBuyerMapping,
  suggestProductMapping,
  type BuyerField,
  type CleanedBuyer,
  type CleanedProduct,
  type ParsedSheet,
  type ProductField,
  type ReviewItem,
} from '@/lib/clean';

export const entityTypeSchema = z.enum(['buyers', 'products']);
export type ImportEntityType = z.infer<typeof entityTypeSchema>;

export const BUYER_TARGET_FIELDS: { key: BuyerField; label: string; required?: boolean }[] = [
  { key: 'name', label: 'Buyer / Shop / Hospital Name', required: true },
  { key: 'external_code', label: 'Party Code (for idempotent upsert)' },
  { key: 'type', label: 'Type (medical / hospital / clinic / other)' },
  { key: 'grade', label: 'Internal Grade (A-F)' },
  { key: 'grade_notes', label: 'Grade Notes' },
  { key: 'contact_person', label: 'Contact Person' },
  { key: 'phone', label: 'Phone / Mobile' },
  { key: 'whatsapp', label: 'WhatsApp Number' },
  { key: 'email', label: 'Email' },
  { key: 'address', label: 'Address' },
  { key: 'area', label: 'Area / Locality' },
  { key: 'city', label: 'City' },
  { key: 'gstin', label: 'GSTIN' },
  { key: 'drug_licence_no', label: 'Drug Licence No' },
];

export const PRODUCT_TARGET_FIELDS: { key: ProductField; label: string; required?: boolean }[] = [
  { key: 'name', label: 'Product / Item Name', required: true },
  { key: 'external_code', label: 'Product Code (for idempotent upsert)' },
  { key: 'company', label: 'Company / Manufacturer' },
  { key: 'pack', label: 'Pack / Size' },
  { key: 'category', label: 'Category / Salt' },
  { key: 'hsn', label: 'HSN Code' },
  { key: 'mrp', label: 'MRP' },
  { key: 'rate', label: 'Selling Rate', required: true },
  { key: 'gst_percent', label: 'GST %' },
  { key: 'stock', label: 'Stock / Balance' },
];

export interface SheetMeta {
  name: string;
  rowCount: number;
  headerRowIndex: number;
  headers: string[];
  suggestedMapping: Record<string, string[]>;
}

export interface ImportPreviewResult {
  entityType: ImportEntityType;
  fileName: string;
  sheets: SheetMeta[];
  activeSheet: string;
  mapping: Record<string, string[]>;
  summary: {
    inputCount: number;
    validCount: number;
    droppedCount: number;
    mergedCount: number;
    flaggedCount: number;
    guessedCount: number;
  };
  previewRows: (CleanedBuyer | CleanedProduct)[];
  reviewItems: ReviewItem[];
  validationWarnings: { rowName: string; message: string }[];
  cleanedBuyers?: CleanedBuyer[];
  cleanedProducts?: CleanedProduct[];
}

function normalizeUserMapping(
  rawMapping: Record<string, string | string[]> | undefined,
  suggested: Record<string, string[]>
): Record<string, string[]> {
  if (!rawMapping) return suggested;
  const out: Record<string, string[]> = {};
  for (const [key, val] of Object.entries(rawMapping)) {
    if (Array.isArray(val)) {
      const filtered = val.map((v) => v.trim()).filter(Boolean);
      if (filtered.length > 0) out[key] = filtered;
    } else if (typeof val === 'string' && val.trim() !== '' && val !== '__none__') {
      out[key] = [val.trim()];
    }
  }
  return out;
}

export function processUploadedWorkbook(params: {
  buffer: Buffer;
  fileName: string;
  entityType: ImportEntityType;
  sheetName?: string;
  customMapping?: Record<string, string | string[]>;
}): ImportPreviewResult {
  const parsedSheets: ParsedSheet[] = parseWorkbookBuffer(params.buffer, params.fileName);
  if (parsedSheets.length === 0) {
    throw new Error('No readable sheets found in uploaded file.');
  }

  const sheets: SheetMeta[] = parsedSheets.map((s) => ({
    name: s.sheet,
    rowCount: s.rows.length,
    headerRowIndex: s.headerRowIndex + 1,
    headers: s.headers,
    suggestedMapping:
      params.entityType === 'buyers'
        ? (suggestBuyerMapping(s.headers) as Record<string, string[]>)
        : (suggestProductMapping(s.headers) as Record<string, string[]>),
  }));

  const targetSheet =
    parsedSheets.find((s) => s.sheet === params.sheetName) ||
    parsedSheets.find((s) => s.rows.length > 0) ||
    parsedSheets[0];

  const activeMeta = sheets.find((s) => s.name === targetSheet.sheet)!;
  const mapping = normalizeUserMapping(params.customMapping, activeMeta.suggestedMapping);

  const validationWarnings: { rowName: string; message: string }[] = [];

  if (params.entityType === 'buyers') {
    const cleaned = cleanBuyerSheets([targetSheet], {
      columnMapping: mapping as Partial<Record<BuyerField, string[]>>,
    });

    for (const b of cleaned.buyers) {
      if (!b.phone) {
        validationWarnings.push({
          rowName: b.name,
          message: 'Missing valid +91 mobile number (buyer will require verification bypass or admin update)',
        });
      }
    }

    return {
      entityType: 'buyers',
      fileName: params.fileName,
      sheets,
      activeSheet: targetSheet.sheet,
      mapping,
      summary: {
        inputCount: cleaned.inputCount,
        validCount: cleaned.buyers.length,
        droppedCount: cleaned.droppedCount,
        mergedCount: cleaned.mergedCount,
        flaggedCount: cleaned.reviewItems.filter((r) => r.action === 'flagged').length,
        guessedCount: cleaned.reviewItems.filter((r) => r.action === 'guessed').length,
      },
      previewRows: cleaned.buyers.slice(0, 30),
      reviewItems: cleaned.reviewItems.slice(0, 200),
      validationWarnings: validationWarnings.slice(0, 100),
      cleanedBuyers: cleaned.buyers,
    };
  }

  const cleaned = cleanProductSheets([targetSheet], {
    columnMapping: mapping as Partial<Record<ProductField, string[]>>,
  });

  for (const p of cleaned.products) {
    if (p.rate <= 0) {
      validationWarnings.push({
        rowName: p.name,
        message: 'Selling rate is ₹0 — verify before showing rates to buyers',
      });
    }
  }

  return {
    entityType: 'products',
    fileName: params.fileName,
    sheets,
    activeSheet: targetSheet.sheet,
    mapping,
    summary: {
      inputCount: cleaned.inputCount,
      validCount: cleaned.products.length,
      droppedCount: cleaned.droppedCount,
      mergedCount: cleaned.mergedCount,
      flaggedCount: cleaned.reviewItems.filter((r) => r.action === 'flagged').length,
      guessedCount: cleaned.reviewItems.filter((r) => r.action === 'guessed').length,
    },
    previewRows: cleaned.products.slice(0, 30),
    reviewItems: cleaned.reviewItems.slice(0, 200),
    validationWarnings: validationWarnings.slice(0, 100),
    cleanedProducts: cleaned.products,
  };
}
