import * as fs from 'fs';
import {
  cleanText,
  parseWorkbookFile,
  type CleanedBuyer,
  type CleanedProduct,
  type Grade,
  type BuyerType,
  type StockStatus,
} from '@/lib/clean';

export function loadCleanedBuyersCsv(filePath: string): CleanedBuyer[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Cleaned buyers CSV not found at ${filePath}. Run "npm run clean:data" first.`);
  }

  const sheets = parseWorkbookFile(filePath, 'cleaned-buyers.csv');
  const rows = sheets[0]?.rows || [];

  return rows.map(({ data }) => ({
    external_code: cleanText(data['external_code']) || null,
    name: cleanText(data['name']),
    normalized_name: cleanText(data['normalized_name']),
    type: (cleanText(data['type']) || 'medical') as BuyerType,
    grade: (cleanText(data['grade']) || null) as Grade | null,
    grade_notes: cleanText(data['grade_notes']) || null,
    contact_person: cleanText(data['contact_person']) || null,
    phone: cleanText(data['phone']) || null,
    whatsapp: cleanText(data['whatsapp']) || null,
    email: cleanText(data['email']) || null,
    address: cleanText(data['address']) || null,
    area: cleanText(data['area']) || null,
    city: cleanText(data['city']) || null,
    gstin: cleanText(data['gstin']) || null,
    drug_licence_no: cleanText(data['drug_licence_no']) || null,
    active: cleanText(data['active']).toLowerCase() !== 'false',
    source_files: cleanText(data['source_files'])
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean),
  }));
}

export function loadCleanedProductsCsv(filePath: string): CleanedProduct[] {
  if (!fs.existsSync(filePath)) {
    throw new Error(`Cleaned products CSV not found at ${filePath}. Run "npm run clean:data" first.`);
  }

  const sheets = parseWorkbookFile(filePath, 'cleaned-products.csv');
  const rows = sheets[0]?.rows || [];

  return rows.map(({ data }) => {
    const mrpStr = cleanText(data['mrp']);
    const rateStr = cleanText(data['rate']);
    const gstStr = cleanText(data['gst_percent']);
    const mrp = mrpStr ? Number.parseFloat(mrpStr) : null;
    const rate = rateStr ? Number.parseFloat(rateStr) : 0;
    const gst_percent = gstStr ? Number.parseFloat(gstStr) : 0;

    return {
      external_code: cleanText(data['external_code']) || null,
      name: cleanText(data['name']),
      normalized_name: cleanText(data['normalized_name']),
      company: cleanText(data['company']) || null,
      category: cleanText(data['category']) || null,
      pack: cleanText(data['pack']) || null,
      hsn: cleanText(data['hsn']) || null,
      mrp: mrp !== null && Number.isFinite(mrp) ? mrp : null,
      rate: Number.isFinite(rate) ? rate : 0,
      gst_percent: Number.isFinite(gst_percent) ? gst_percent : 0,
      stock_status: (cleanText(data['stock_status']) || 'in_stock') as StockStatus,
      active: cleanText(data['active']).toLowerCase() !== 'false',
      source_files: cleanText(data['source_files'])
        .split(';')
        .map((s) => s.trim())
        .filter(Boolean),
    };
  });
}
