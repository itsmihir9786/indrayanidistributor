import { describe, it, expect } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildNormalizedName,
  cleanBuyerSheets,
  cleanProductSheets,
  cleanText,
  dedupeBuyers,
  inferBuyerType,
  normalizeGrade,
  normalizePhones,
  normalizePrice,
  parseWorkbookBuffer,
  toTitleCase,
} from '../index';

describe('normalize helpers', () => {
  it('collapses whitespace and preserves Indian pharma abbreviations in title case', () => {
    expect(cleanText('  SHREE   MEDICAL  &  STORES\t ')).toBe('SHREE MEDICAL & STORES');
    expect(toTitleCase('VAMIKA MEDICAL&GENERAL STORES PVT. LTD.')).toBe(
      'Vamika Medical & General Stores Pvt. Ltd.'
    );
    expect(toTitleCase('M/S SHREE RAM PHARMA')).toBe('M/s Shree Ram Pharma');
  });

  it('builds normalized_name stripping punctuation and noise words while keeping search tokens', () => {
    expect(buildNormalizedName('M/s. Shree Medical & General Stores')).toBe(
      'shree medical general stores'
    );
    expect(buildNormalizedName('The Apex Hospital Pvt. Ltd.')).toBe('apex hospital pvt ltd');
  });

  it('normalizes Indian phone numbers to +91XXXXXXXXXX and handles multiple numbers', () => {
    const res = normalizePhones(['09876543210 / 919822012345, 134, 0251-2400000']);
    expect(res.primary).toBe('+919876543210');
    expect(res.allValid).toEqual(['+919876543210', '+919822012345']);
    expect(res.droppedTokens).toEqual(['134', '0251-2400000']);
  });

  it('normalizes grades A-F and reports unmapped values', () => {
    expect(normalizeGrade('a')).toEqual({ grade: 'A', unmapped: null, guessed: false });
    expect(normalizeGrade('A+')).toEqual({ grade: 'A', unmapped: null, guessed: true });
    expect(normalizeGrade('Grade B')).toEqual({ grade: 'B', unmapped: null, guessed: false });
    expect(normalizeGrade('Class c')).toEqual({ grade: 'C', unmapped: null, guessed: false });
    expect(normalizeGrade('XYZ')).toEqual({ grade: null, unmapped: 'XYZ', guessed: false });
    expect(normalizeGrade('')).toEqual({ grade: null, unmapped: null, guessed: false });
  });

  it('normalizes prices with currency symbols and commas', () => {
    expect(normalizePrice('₹ 1,250.50/-')).toBe(1250.5);
    expect(normalizePrice('Rs. 480')).toBe(480);
    expect(normalizePrice('N/A')).toBeNull();
  });

  it('infers buyer types accurately', () => {
    expect(inferBuyerType('Apex Care Hospital').type).toBe('hospital');
    expect(inferBuyerType('Dr. Kavita Clinic', '', 'DR').type).toBe('clinic');
    expect(inferBuyerType('Laxmi Pharmacy').type).toBe('medical');
  });
});

describe('workbook parsing, junk skipping, and deduplication', () => {
  it('detects non-zero header rows, expands merges, and skips blank/total/repeated headers', () => {
    const aoa = [
      ['INDRAYANI DISTRIBUTOR - PARTY LIST', '', '', ''],
      ['', '', '', ''],
      ['Party Name', 'Mobile', 'City', 'Grade'],
      ['Shree Medical & Stores', '9822012345', 'Kalyan', 'Grade A'],
      ['', '', '', ''],
      ['Party Name', 'Mobile', 'City', 'Grade'], // repeated header
      ['Grand Total', '', '', ''],
      ['Apex Care Hospital', '9000000011', 'Dombivli', 'B+'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 3 } }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Buyers');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const sheets = parseWorkbookBuffer(buf, 'test-buyers.xlsx');
    expect(sheets).toHaveLength(1);
    expect(sheets[0].headerRowIndex).toBe(2);
    expect(sheets[0].rows).toHaveLength(2);
    expect(sheets[0].skippedRows).toHaveLength(2);

    const res = cleanBuyerSheets(sheets);
    expect(res.buyers).toHaveLength(2);
    expect(res.buyers[0].grade).toBe('A');
    expect(res.buyers[1].grade).toBe('B');
    expect(res.buyers[1].type).toBe('hospital');
  });

  it('deduplicates buyers and resolves conflicting grades by majority while flagging review', () => {
    const common = {
      external_code: null,
      type: 'medical' as const,
      grade_notes: null,
      contact_person: null,
      phone: '+919000000022',
      whatsapp: '+919000000022',
      email: null,
      address: null,
      area: null,
      city: 'Kalyan',
      gstin: null,
      drug_licence_no: null,
      active: true,
    };

    const res = dedupeBuyers([
      {
        sourceFile: 'f1.xlsx',
        sheet: 'S1',
        rowNumber: 2,
        buyer: {
          ...common,
          name: 'Dr. Kavita Vaseem Rao',
          normalized_name: buildNormalizedName('Dr. Kavita Vaseem Rao'),
          grade: 'B',
          source_files: ['f1.xlsx'],
        },
      },
      {
        sourceFile: 'f2.xlsx',
        sheet: 'S1',
        rowNumber: 5,
        buyer: {
          ...common,
          name: 'Dr. Kavita Waseem Rao',
          normalized_name: buildNormalizedName('Dr. Kavita Waseem Rao'),
          grade: 'B',
          city: null,
          source_files: ['f2.xlsx'],
        },
      },
      {
        sourceFile: 'f3.xlsx',
        sheet: 'S1',
        rowNumber: 8,
        buyer: {
          ...common,
          name: 'Dr. Kavita Vaseem Rao',
          normalized_name: buildNormalizedName('Dr. Kavita Vaseem Rao'),
          grade: 'C',
          gstin: '27AAAAA0000A1Z5',
          source_files: ['f3.xlsx'],
        },
      },
    ]);

    expect(res.cleaned).toHaveLength(1);
    expect(res.cleaned[0].grade).toBe('B'); // most frequent (2 vs 1)
    expect(res.cleaned[0].gstin).toBe('27AAAAA0000A1Z5'); // merged completeness
    expect(res.cleaned[0].source_files).toEqual(['f3.xlsx', 'f1.xlsx', 'f2.xlsx']);
    expect(res.reviewItems.some((r) => r.action === 'flagged' && r.reason.includes('Conflicting grades'))).toBe(true);
  });

  it('cleans products and drops zero-price junk items', () => {
    const aoa = [
      ['Item Name', 'Company', 'Pack', 'HSN', 'MRP', 'Rate', 'GST %', 'Stock'],
      ['Merotas 1gm Inj', 'Intas', '1s', '30041090', '₹1,000.31', '₹250', '5%', '12'],
      ['Empty Item', 'Intas', '', '', '0', '0', '0', '0'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Products');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const sheets = parseWorkbookBuffer(buf, 'products.xlsx');
    const res = cleanProductSheets(sheets);
    expect(res.products).toHaveLength(1);
    expect(res.products[0].mrp).toBe(1000.31);
    expect(res.products[0].rate).toBe(250);
    expect(res.products[0].gst_percent).toBe(5);
    expect(res.products[0].stock_status).toBe('in_stock');
    expect(res.droppedCount).toBe(1);
  });
});
