import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';
import { cleanText, isJunkOrSummaryRow } from './normalize';

export interface ParsedSheet {
  file: string;
  sheet: string;
  totalRawRows: number;
  headerRowIndex: number; // 0-based index in raw grid
  headers: string[];
  rows: { rowNumber: number; data: Record<string, string> }[];
  skippedRows: { rowNumber: number; reason: string; raw: string }[];
}

const HEADER_KEYWORDS = new Set([
  'name',
  'party',
  'parnam',
  'customer',
  'buyer',
  'shop',
  'medical',
  'hospital',
  'product',
  'item',
  'billname',
  'company',
  'manufacturer',
  'mfg',
  'pack',
  'packing',
  'hsn',
  'mrp',
  'rate',
  'ratea',
  'gst',
  'cgst',
  'igst',
  'stock',
  'balance',
  'qty',
  'phone',
  'phone1',
  'phone4',
  'mobile',
  'whatsapp',
  'email',
  'address',
  'paradd',
  'area',
  'city',
  'gstin',
  'gstno',
  'dlno',
  'grade',
  'rating',
  'class',
  'category',
  'scode',
  'ordno',
  'code',
  'type',
  'status',
]);

function decodeCsvBuffer(buf: Buffer): string {
  // Check UTF-8 BOM or valid UTF-8
  if (buf.length >= 3 && buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    return buf.toString('utf8');
  }
  const utf8 = buf.toString('utf8');
  // Replacement char U+FFFD indicates non-UTF-8 (e.g. Marg Windows-1252 / Latin-1)
  if (!utf8.includes('\uFFFD')) {
    return utf8;
  }
  return buf.toString('latin1');
}

function expandMerges(sheet: XLSX.WorkSheet, grid: unknown[][]): void {
  const merges = sheet['!merges'];
  if (!merges || merges.length === 0) return;

  for (const merge of merges) {
    const topLeft = grid[merge.s.r]?.[merge.s.c];
    if (topLeft === undefined || topLeft === null || cleanText(topLeft) === '') continue;
    for (let r = merge.s.r; r <= merge.e.r; r++) {
      if (!grid[r]) grid[r] = [];
      for (let c = merge.s.c; c <= merge.e.c; c++) {
        if (grid[r][c] === undefined || grid[r][c] === null || cleanText(grid[r][c]) === '') {
          grid[r][c] = topLeft;
        }
      }
    }
  }
}

export function detectHeaderRow(grid: unknown[][]): number {
  const scanLimit = Math.min(grid.length, 25);
  let bestIdx = 0;
  let bestScore = -1;

  for (let i = 0; i < scanLimit; i++) {
    const row = grid[i] || [];
    const cells = row.map((c) => cleanText(c));
    const nonEmpty = cells.filter(Boolean);
    if (nonEmpty.length < 2) continue;

    // Penalize pure numeric rows
    const stringLike = nonEmpty.filter((c) => /[a-zA-Z]/.test(c));
    if (stringLike.length === 0) continue;

    const uniqueRatio = new Set(nonEmpty.map((c) => c.toLowerCase())).size / nonEmpty.length;
    let keywordHits = 0;
    for (const c of nonEmpty) {
      const norm = c.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (HEADER_KEYWORDS.has(norm)) keywordHits += 1;
      else {
        const words = c.toLowerCase().split(/[^a-z0-9]+/);
        if (words.some((w) => HEADER_KEYWORDS.has(w))) keywordHits += 0.5;
      }
    }

    const score = nonEmpty.length * 1.5 + keywordHits * 5 + uniqueRatio * 3 - i * 0.1;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }

  return bestIdx;
}

export function parseWorkbookBuffer(buffer: Buffer, fileName: string): ParsedSheet[] {
  const ext = path.extname(fileName).toLowerCase();
  let wb: XLSX.WorkBook;

  if (ext === '.csv') {
    const text = decodeCsvBuffer(buffer);
    wb = XLSX.read(text, { type: 'string', raw: true });
  } else {
    wb = XLSX.read(buffer, { type: 'buffer', raw: true });
  }

  const results: ParsedSheet[] = [];

  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    if (!ws) continue;

    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '', blankrows: true });
    if (grid.length === 0) {
      results.push({
        file: fileName,
        sheet: sheetName,
        totalRawRows: 0,
        headerRowIndex: 0,
        headers: [],
        rows: [],
        skippedRows: [],
      });
      continue;
    }

    expandMerges(ws, grid);
    const headerIdx = detectHeaderRow(grid);
    const rawHeaderRow = (grid[headerIdx] || []).map((c, idx) => cleanText(c) || `COL_${idx + 1}`);

    // Deduplicate headers if repeated in same header row
    const seen = new Map<string, number>();
    const headers = rawHeaderRow.map((h) => {
      const count = seen.get(h) || 0;
      seen.set(h, count + 1);
      return count === 0 ? h : `${h}_${count + 1}`;
    });

    const rows: { rowNumber: number; data: Record<string, string> }[] = [];
    const skippedRows: { rowNumber: number; reason: string; raw: string }[] = [];
    const headerSignature = rawHeaderRow.map((h) => h.toLowerCase()).join('|');

    for (let r = headerIdx + 1; r < grid.length; r++) {
      const rawRow = grid[r] || [];
      const cells = headers.map((_, ci) => cleanText(rawRow[ci]));

      if (cells.every((c) => c === '')) {
        continue; // Skip blank rows silently
      }

      if (isJunkOrSummaryRow(cells)) {
        skippedRows.push({
          rowNumber: r + 1,
          reason: 'Total / summary / junk row',
          raw: cells.filter(Boolean).slice(0, 5).join(' | '),
        });
        continue;
      }

      // Skip repeated header rows inside tables
      if (cells.map((c) => c.toLowerCase()).join('|') === headerSignature) {
        skippedRows.push({
          rowNumber: r + 1,
          reason: 'Repeated header row',
          raw: cells.filter(Boolean).slice(0, 5).join(' | '),
        });
        continue;
      }

      const data: Record<string, string> = {};
      for (let c = 0; c < headers.length; c++) {
        data[headers[c]] = cells[c] ?? '';
      }
      rows.push({ rowNumber: r + 1, data });
    }

    results.push({
      file: fileName,
      sheet: sheetName,
      totalRawRows: grid.length,
      headerRowIndex: headerIdx,
      headers,
      rows,
      skippedRows,
    });
  }

  return results;
}

export function parseWorkbookFile(filePath: string, displayName?: string): ParsedSheet[] {
  const buf = fs.readFileSync(filePath);
  return parseWorkbookBuffer(buf, displayName || path.basename(filePath));
}
