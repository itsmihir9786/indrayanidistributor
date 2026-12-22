import type { ParsedSheet } from './parse-workbook';
import type { SheetInspection } from './types';

export type BuyerField =
  | 'external_code'
  | 'name'
  | 'type'
  | 'contact_person'
  | 'phone'
  | 'whatsapp'
  | 'email'
  | 'address'
  | 'area'
  | 'city'
  | 'gstin'
  | 'drug_licence_no'
  | 'grade'
  | 'grade_notes'
  | 'account_group';

export type ProductField =
  | 'external_code'
  | 'name'
  | 'company'
  | 'pack'
  | 'category'
  | 'hsn'
  | 'mrp'
  | 'rate'
  | 'gst_percent'
  | 'stock';

const BUYER_PATTERNS: [RegExp, string, BuyerField | null][] = [
  [/^(parnam|party\s*name|buyer\s*name|customer\s*name|shop\s*name|firm\s*name|account\s*name|ledger\s*name|name)$/i, 'Buyer / Party Name', 'name'],
  [/^(scode|group|account\s*group|ledger\s*group)$/i, 'Marg Account Group Code (C6 = Sundry Debtors)', 'account_group'],
  [/^(ordno|party\s*code|buyer\s*code|cust\s*id|custid|codep)$/i, 'Party / Buyer Code', 'external_code'],
  [/^(type|buyer\s*type|party\s*type|establishment)$/i, 'Buyer Type (medical/hospital/clinic)', 'type'],
  [/^(confir|contact\s*person|contact\s*name|owner|proprietor|doctor)$/i, 'Contact Person', 'contact_person'],
  [/^(whatsapp|wa\s*no|whats\s*app)$/i, 'WhatsApp Number', 'whatsapp'],
  [/^(phone4|mobile|mob|cell|contact\s*no|phone|phone1|phone2|phone3|tel|telephone)$/i, 'Phone / Mobile Number', 'phone'],
  [/^(email|e-mail|mail|email\s*id)$/i, 'Email Address', 'email'],
  [/^(paradd|paradd1|paradd2|address|addr|street|location)$/i, 'Street Address', 'address'],
  [/^(area|locality|route|rout|zone)$/i, 'Area / Locality Code or Name', 'area'],
  [/^(city|town|district|place)$/i, 'City / Town', 'city'],
  [/^(gstno|gstin|gst\s*no|gst\s*number)$/i, 'GSTIN Number', 'gstin'],
  [/^(dlno|dl\s*no|drug\s*licen[cs]e|drug\s*lic|licno|licence)$/i, 'Drug Licence Number', 'drug_licence_no'],
  [/^(grade|rating|class|tier|buyer\s*grade|credit\s*grade|score|rank)$/i, 'Admin Buyer Grade (A-F)', 'grade'],
  [/^(grade\s*notes|rating\s*notes|remarks?|reasion)$/i, 'Notes / Remarks', 'grade_notes'],
];

const PRODUCT_PATTERNS: [RegExp, string, ProductField | null][] = [
  [/^(product|item\s*name|product\s*name|medicine|drug\s*name|billname|item)$/i, 'Product / Item Name', 'name'],
  [/^(code|item\s*code|product\s*code|sku|margcode)$/i, 'Product Code', 'external_code'],
  [/^(company|manufacturer|mfg|mfr|brand|make|gcode)$/i, 'Company / Manufacturer (or Code)', 'company'],
  [/^(packing|pack|size|unit|uom|pack\s*size)$/i, 'Pack / Size', 'pack'],
  [/^(category|salt|generic|composition|therapeutic|gcode3)$/i, 'Category / Salt / Generic', 'category'],
  [/^(hsn|hsn\s*code|sac|gcode6)$/i, 'HSN Code (or Lookup Code)', 'hsn'],
  [/^(mrp|max\s*retail\s*price)$/i, 'MRP (Max Retail Price)', 'mrp'],
  [/^(ratea|rate|ptr|pts|sale\s*rate|selling\s*rate|price|wholesale\s*rate)$/i, 'Selling Rate', 'rate'],
  [/^(igst|gst|gst\s*%|gst\s*percent|tax|saltax|cgst)$/i, 'GST % / Tax', 'gst_percent'],
  [/^(balance|stock|qty|quantity|avail|b_a|closing\s*stock)$/i, 'Stock Quantity / Balance', 'stock'],
];

const MARG_EXTRA_MEANINGS: [RegExp, string][] = [
  [/^prate|lprate$/i, 'Purchase Rate (internal cost)'],
  [/^rate[b-i]$/i, 'Alternate Marg Rate Tier'],
  [/^price$/i, 'Marg Price List Tier Code (A/B/C/M/P, not A-F grade)'],
  [/^limit$/i, 'Credit Limit'],
  [/^opning|opening|debit|credit$/i, 'Ledger Accounting Figures'],
  [/^duedays$/i, 'Credit Due Days'],
  [/^dsm$/i, 'Pincode / DSM Code'],
  [/^itno$/i, 'PAN / IT Number'],
  [/^batchno|batch$/i, 'Batch Number'],
  [/^exp|mfd$/i, 'Expiry / Manufacturing Date'],
  [/^voucher|vcn$/i, 'Invoice / Voucher Number'],
];

export function detectColumnMeaning(header: string, samples: string[]): {
  meaning: string;
  confidence: 'high' | 'medium' | 'low';
  buyerField?: BuyerField;
  productField?: ProductField;
} {
  const h = header.trim();

  for (const [re, meaning, field] of BUYER_PATTERNS) {
    if (re.test(h)) {
      return { meaning, confidence: 'high', buyerField: field ?? undefined };
    }
  }
  for (const [re, meaning, field] of PRODUCT_PATTERNS) {
    if (re.test(h)) {
      return { meaning, confidence: 'high', productField: field ?? undefined };
    }
  }
  for (const [re, meaning] of MARG_EXTRA_MEANINGS) {
    if (re.test(h)) {
      return { meaning, confidence: 'medium' };
    }
  }

  // Fallback heuristics on sample values
  const nonEmpty = samples.filter(Boolean);
  if (nonEmpty.some((v) => /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]/.test(v))) {
    return { meaning: 'Likely GSTIN', confidence: 'medium', buyerField: 'gstin' };
  }
  if (nonEmpty.some((v) => /^(\+91|0)?[6-9]\d{9}$/.test(v.replace(/\D/g, '')))) {
    return { meaning: 'Likely Phone Number', confidence: 'medium', buyerField: 'phone' };
  }
  if (nonEmpty.some((v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))) {
    return { meaning: 'Likely Email Address', confidence: 'medium', buyerField: 'email' };
  }

  return { meaning: 'Other / Auxiliary Column', confidence: 'low' };
}

export function classifySheetKind(parsed: ParsedSheet): SheetInspection['detectedKind'] {
  if (parsed.rows.length === 0) return 'empty';
  const fileLower = parsed.file.toLowerCase();
  const headerSet = new Set(parsed.headers.map((h) => h.toLowerCase()));

  if (fileLower.includes('saletype') || fileLower.includes('acgroup')) return 'lookup';
  if (
    fileLower.includes('dis.csv') ||
    fileLower.includes('mdis') ||
    fileLower.includes('gledger') ||
    fileLower.includes('ggmonth') ||
    fileLower.includes('glmonth') ||
    fileLower.includes('pend') ||
    fileLower.includes('margsync') ||
    fileLower.includes('malter') ||
    fileLower.includes('mdoc') ||
    fileLower.includes('slipno') ||
    fileLower.includes('subdis') ||
    fileLower.includes('support') ||
    fileLower.includes('grefro') ||
    fileLower.includes('billserial') ||
    fileLower.includes('rate.csv')
  ) {
    return 'transactions';
  }

  if (headerSet.has('parnam') || (headerSet.has('phone4') && headerSet.has('dlno')) || fileLower.includes('buyer')) {
    return 'buyers';
  }
  if (headerSet.has('product') || headerSet.has('billname') || (headerSet.has('mrp') && headerSet.has('ratea')) || fileLower.includes('product')) {
    return 'products';
  }

  // Generic header voting for uploaded Excel/CSV files
  let buyerHits = 0;
  let productHits = 0;
  for (const h of parsed.headers) {
    if (BUYER_PATTERNS.some(([re]) => re.test(h))) buyerHits++;
    if (PRODUCT_PATTERNS.some(([re]) => re.test(h))) productHits++;
  }
  if (buyerHits > productHits && buyerHits >= 2) return 'buyers';
  if (productHits >= buyerHits && productHits >= 2) return 'products';
  return 'unknown';
}

export function inspectParsedSheet(parsed: ParsedSheet): SheetInspection {
  const sampleRows = parsed.rows.slice(0, 3).map((r) => r.data);
  const columns = parsed.headers.map((name, index) => {
    const samples = sampleRows.map((row) => row[name] || '');
    const det = detectColumnMeaning(name, samples);
    return {
      index,
      name,
      meaning: det.meaning,
      confidence: det.confidence,
    };
  });

  return {
    file: parsed.file,
    sheet: parsed.sheet,
    rowCount: parsed.rows.length,
    headerRowIndex: parsed.headerRowIndex + 1,
    columns,
    sampleRows,
    detectedKind: classifySheetKind(parsed),
  };
}

export function suggestBuyerMapping(headers: string[]): Partial<Record<BuyerField, string[]>> {
  const map: Partial<Record<BuyerField, string[]>> = {};
  for (const h of headers) {
    const det = detectColumnMeaning(h, []);
    if (det.buyerField) {
      map[det.buyerField] = [...(map[det.buyerField] || []), h];
    }
  }
  return map;
}

export function suggestProductMapping(headers: string[]): Partial<Record<ProductField, string[]>> {
  const map: Partial<Record<ProductField, string[]>> = {};
  for (const h of headers) {
    const det = detectColumnMeaning(h, []);
    if (det.productField) {
      map[det.productField] = [...(map[det.productField] || []), h];
    }
  }
  return map;
}
