import { describe, it, expect } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as XLSX from 'xlsx';
import { loadCleanedBuyersCsv, loadCleanedProductsCsv } from '../csv-loader';
import { cleanedBuyerSchema, cleanedProductSchema } from '../upsert';
import { processUploadedWorkbook } from '../run-sheet-import';

describe('Stage 2 importers', () => {
  it('loads and schema-validates cleaned-buyers.csv and cleaned-products.csv', () => {
    const buyersPath = path.join(process.cwd(), 'data', 'output', 'cleaned-buyers.csv');
    const productsPath = path.join(process.cwd(), 'data', 'output', 'cleaned-products.csv');

    if (fs.existsSync(buyersPath)) {
      const buyers = loadCleanedBuyersCsv(buyersPath);
      expect(buyers.length).toBe(920);
      for (const b of buyers) {
        const parsed = cleanedBuyerSchema.safeParse(b);
        expect(parsed.success).toBe(true);
      }
    }

    if (fs.existsSync(productsPath)) {
      const products = loadCleanedProductsCsv(productsPath);
      expect(products.length).toBe(4207);
      for (const p of products) {
        const parsed = cleanedProductSchema.safeParse(p);
        expect(parsed.success).toBe(true);
      }
    }
  });

  it('processes an uploaded Excel workbook with auto-suggested & custom mapping', () => {
    const aoa = [
      ['Distributor Export'],
      ['Shop Title', 'Mob No', 'City Name', 'Rating'],
      ['Apex Medical Store', '9822012345', 'Kalyan', 'A+'],
      ['City Clinic', '', 'Thane', 'Grade B'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SheetBuyers');
    const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const preview = processUploadedWorkbook({
      buffer: buf,
      fileName: 'new-buyers.xlsx',
      entityType: 'buyers',
      customMapping: {
        name: 'Shop Title',
        phone: 'Mob No',
        city: 'City Name',
        grade: 'Rating',
      },
    });

    expect(preview.activeSheet).toBe('SheetBuyers');
    expect(preview.summary.validCount).toBe(2);
    expect(preview.cleanedBuyers?.[0].grade).toBe('A');
    expect(preview.cleanedBuyers?.[0].phone).toBe('+919822012345');
    expect(preview.cleanedBuyers?.[1].grade).toBe('B');
    // Missing phone warning for City Clinic
    expect(preview.validationWarnings).toHaveLength(1);
    expect(preview.validationWarnings[0].rowName).toBe('City Clinic');
  });
});
