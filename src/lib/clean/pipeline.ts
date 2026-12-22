import * as fs from 'fs';
import * as path from 'path';
import {
  buildNormalizedName,
  cleanText,
  inferBuyerType,
  inferStockStatus,
  normalizeGrade,
  normalizeGstPercent,
  normalizeGstin,
  normalizePhones,
  normalizePrice,
  sanitizeImportedText,
  toTitleCase,
} from './normalize';
import {
  BuyerField,
  ProductField,
  suggestBuyerMapping,
  suggestProductMapping,
} from './detect-columns';
import { ParsedSheet, parseWorkbookFile } from './parse-workbook';
import { BuyerRowInput, dedupeBuyers, dedupeProducts, ProductRowInput } from './dedupe';
import type {
  CleanedBuyer,
  CleanedProduct,
  CleaningSummary,
  ReviewItem,
} from './types';

export interface MargLookups {
  areas: Map<string, string>;
  routes: Map<string, string>;
  companies: Map<string, string>;
  salts: Map<string, string>;
  hsns: Map<string, string>;
}

export function loadMargLookups(saletypeSheets: ParsedSheet[]): MargLookups {
  const lookups: MargLookups = {
    areas: new Map(),
    routes: new Map(),
    companies: new Map(),
    salts: new Map(),
    hsns: new Map(),
  };

  for (const sheet of saletypeSheets) {
    for (const row of sheet.rows) {
      const sg = cleanText(row.data['SGCODE']);
      const sc = cleanText(row.data['SCODE']);
      const parnam = cleanText(row.data['PARNAM']);
      const sname = cleanText(row.data['SNAME']);
      if (!sg || !sc) continue;
      if (parnam === '-BLANK-' && sname === '-BLANK-') continue;

      if (sg === 'AREA') {
        lookups.areas.set(sc, toTitleCase(parnam || sname).replace(/\bDombivali\b/gi, 'Dombivli'));
      } else if (sg === 'ROUT') {
        lookups.routes.set(sc, toTitleCase(parnam || sname).replace(/\bDombivali\b/gi, 'Dombivli'));
      } else if (sg === 'ZZZZZZ') {
        if (parnam && parnam !== '-BLANK-') lookups.companies.set(sc, toTitleCase(parnam));
      } else if (sg === 'SALT') {
        const val = sname && sname !== '-BLANK-' ? sname : parnam;
        if (val && val !== '-BLANK-') lookups.salts.set(sc, toTitleCase(val));
      } else if (sg === 'COMMCD') {
        const hsnMatch = (parnam || sname).match(/\b(\d{4,8})\b/);
        if (hsnMatch) lookups.hsns.set(sc, hsnMatch[1]);
      }
    }
  }

  return lookups;
}

const KNOWN_CITIES = [
  'Kalyan',
  'Dombivli',
  'Dombivali',
  'Ulhasnagar',
  'Ambernath',
  'Badlapur',
  'Thane',
  'Bhiwandi',
  'Diva',
  'Mumbra',
  'Kalwa',
  'Titwala',
  'Shahapur',
  'Murbad',
  'Karjat',
  'Panvel',
  'Navi Mumbai',
  'Mumbai',
  'Ghatkopar',
  'Mulund',
  'Vashi',
  'Kharghar',
  'Taloja',
];

function inferCityFromText(text: string): string | null {
  const lower = text.toLowerCase();
  for (const city of KNOWN_CITIES) {
    if (lower.includes(city.toLowerCase())) {
      return city === 'Dombivali' ? 'Dombivli' : city;
    }
  }
  return null;
}

function normalizeCityName(raw: string): string | null {
  const c = cleanText(raw);
  if (!c) return null;
  const title = toTitleCase(c)
    .replace(/\bDombivali\b/gi, 'Dombivli')
    .replace(/\bTahne\b/gi, 'Thane')
    .replace(/\s*[-(\s]+(?:East|West|E|W)\)?$/i, '')
    .trim();
  return title || null;
}

const NON_PHARMA_PRODUCT_RE =
  /^(COURIER CHARGES|TRANSPORTATION CHARGES|XPC REPAIR PART|MITSUBISHI ELECTRIC SPLIT AC|SALESMAN APPLICATION|ELECTRIC BIKE\/SCOOTER|EXIDE BETTRIES|SPARPART|LAPTOP|EXESERIES|FAN|SUNGLASSES-16)$/i;

export interface CleanBuyersOptions {
  lookups?: MargLookups;
  columnMapping?: Partial<Record<BuyerField, string[]>>;
}

export function cleanBuyerSheets(
  sheets: ParsedSheet[],
  options: CleanBuyersOptions = {}
): {
  buyers: CleanedBuyer[];
  reviewItems: ReviewItem[];
  inputCount: number;
  droppedCount: number;
  mergedCount: number;
} {
  const lookups = options.lookups;
  const reviewItems: ReviewItem[] = [];
  const validInputs: BuyerRowInput[] = [];
  let inputCount = 0;
  let droppedCount = 0;

  for (const sheet of sheets) {
    for (const sk of sheet.skippedRows) {
      reviewItems.push({
        source_file: sheet.file,
        sheet: sheet.sheet,
        row_number: sk.rowNumber,
        entity_type: 'buyer',
        action: 'dropped',
        reason: sk.reason,
        record_name: '',
        details: sk.raw,
      });
      droppedCount++;
    }

    const mapping = options.columnMapping || suggestBuyerMapping(sheet.headers);
    const isMargOrder = sheet.headers.includes('PARNAM') && sheet.headers.includes('SCODE');

    for (const row of sheet.rows) {
      inputCount++;
      const d = row.data;

      // In Marg order.csv, only C6* (Sundry Debtors) are buyers
      if (isMargOrder) {
        const scode = cleanText(d['SCODE']);
        if (!scode.startsWith('C6')) {
          reviewItems.push({
            source_file: sheet.file,
            sheet: sheet.sheet,
            row_number: row.rowNumber,
            entity_type: 'buyer',
            action: 'dropped',
            reason: `Non-buyer Marg account group SCODE="${scode}"`,
            record_name: cleanText(d['PARNAM']),
            details: `ORDNO=${cleanText(d['ORDNO'])}`,
          });
          droppedCount++;
          continue;
        }
        if (scode === 'C6z' || scode === 'C6ý') {
          reviewItems.push({
            source_file: sheet.file,
            sheet: sheet.sheet,
            row_number: row.rowNumber,
            entity_type: 'buyer',
            action: 'dropped',
            reason:
              scode === 'C6z'
                ? 'Internal interest ledger account (C6z), not a buyer'
                : 'Field staff ledger account (C6ý), not a buyer',
            record_name: cleanText(d['PARNAM']),
            details: `ORDNO=${cleanText(d['ORDNO'])}`,
          });
          droppedCount++;
          continue;
        }
      }

      const getFirst = (field: BuyerField): string => {
        const cols = mapping[field] || [];
        for (const col of cols) {
          const v = cleanText(d[col]);
          if (v) return v;
        }
        return '';
      };

      const rawName = sanitizeImportedText(getFirst('name'));
      if (!rawName || /^z{3,}$/i.test(rawName) || rawName === '-BLANK-') {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'buyer',
          action: 'dropped',
          reason: 'Blank or placeholder buyer name',
          record_name: rawName,
          details: '',
        });
        droppedCount++;
        continue;
      }

      const name = toTitleCase(rawName);
      const normalized_name = buildNormalizedName(rawName);
      if (!normalized_name) {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'buyer',
          action: 'dropped',
          reason: 'Normalized name empty after stripping punctuation/noise',
          record_name: rawName,
          details: '',
        });
        droppedCount++;
        continue;
      }

      // Address assembly
      const addrCols = mapping.address || [];
      const addrParts = addrCols
        .map((c) => sanitizeImportedText(d[c]))
        .filter((v) => v && v !== '-BLANK-');
      const address = addrParts.length > 0 ? toTitleCase(addrParts.join(', ')) : null;

      // Area & City (prefer AREA lookup over ROUT lookup in Marg)
      const margAreaCode = cleanText(d['AREA']);
      const margRoutCode = cleanText(d['ROUT']);
      const rawArea = sanitizeImportedText(margAreaCode || getFirst('area'));
      let resolvedArea: string | null = null;
      if (margAreaCode && lookups?.areas.has(margAreaCode)) {
        resolvedArea = lookups.areas.get(margAreaCode)!;
      } else if (margRoutCode && lookups?.routes.has(margRoutCode)) {
        resolvedArea = lookups.routes.get(margRoutCode)!;
      } else if (rawArea && lookups?.areas.has(rawArea)) {
        resolvedArea = lookups.areas.get(rawArea)!;
      } else if (rawArea) {
        resolvedArea = toTitleCase(rawArea);
      }

      const rawCity = sanitizeImportedText(getFirst('city'));
      let city = normalizeCityName(rawCity);
      if (!city) {
        const inferred = inferCityFromText(`${address || ''} ${resolvedArea || ''} ${name}`);
        if (inferred) {
          city = inferred;
          reviewItems.push({
            source_file: sheet.file,
            sheet: sheet.sheet,
            row_number: row.rowNumber,
            entity_type: 'buyer',
            action: 'guessed',
            reason: `Inferred city "${city}" from address/area/name`,
            record_name: name,
            details: `area=${resolvedArea || ''}, address=${address || ''}`,
          });
        }
      }

      // Phones & WhatsApp
      const phoneCols = mapping.phone || [];
      const waCols = mapping.whatsapp || [];
      const rawPhoneVals = phoneCols.map((c) => cleanText(d[c])).filter(Boolean);
      // Also check CONFIR if it looks like a phone number (seen in Marg order.csv!)
      const confirRaw = sanitizeImportedText(getFirst('contact_person'));
      const confirIsPhone = /^\d{7,12}$/.test(confirRaw.replace(/\D/g, '')) && !/[a-zA-Z]/.test(confirRaw);
      if (confirIsPhone) {
        rawPhoneVals.push(confirRaw);
      }

      // Prioritize PHONE4 (mobile in Marg) first if present
      const orderedPhoneVals = [
        ...(cleanText(d['PHONE4']) ? [cleanText(d['PHONE4'])] : []),
        ...rawPhoneVals.filter((v) => v !== cleanText(d['PHONE4'])),
      ];
      const phoneParsed = normalizePhones(orderedPhoneVals);
      const waParsed = normalizePhones(waCols.map((c) => cleanText(d[c])).filter(Boolean));

      if (phoneParsed.droppedTokens.length > 0) {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'buyer',
          action: 'flagged',
          reason: 'Dropped non-mobile / invalid phone number(s) (landlines or short extensions)',
          record_name: name,
          details: phoneParsed.droppedTokens.join(', '),
        });
      }

      const contact_person = confirRaw && !confirIsPhone ? toTitleCase(confirRaw) : null;

      // Grade (only from explicit grade/rating/class column)
      const rawGrade = getFirst('grade');
      const gradeRes = normalizeGrade(rawGrade);
      if (gradeRes.unmapped) {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'buyer',
          action: 'flagged',
          reason: `Could not map grade "${gradeRes.unmapped}" to A-F`,
          record_name: name,
          details: '',
        });
      } else if (gradeRes.guessed) {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'buyer',
          action: 'guessed',
          reason: `Normalized grade "${rawGrade}" -> "${gradeRes.grade}"`,
          record_name: name,
          details: '',
        });
      }

      // Buyer type
      const explicitType = getFirst('type');
      // In Marg order.csv, TYPE='2' is a numeric Marg code, not buyer type
      const typeInput = /^[0-9]+$/.test(explicitType) ? '' : explicitType;
      const typeRes = inferBuyerType(
        name,
        address || '',
        cleanText(d['REF']),
        cleanText(d['DESI']),
        typeInput
      );

      // GSTIN & DL
      const gstin = normalizeGstin(getFirst('gstin'));
      const dlRaw = sanitizeImportedText(getFirst('drug_licence_no'));
      const drug_licence_no = dlRaw && dlRaw !== 'REG NO.' ? dlRaw : null;

      const emailRaw = sanitizeImportedText(getFirst('email'));
      const email = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailRaw) ? emailRaw.toLowerCase() : null;

      const external_code = sanitizeImportedText(getFirst('external_code')) || null;
      const grade_notes = sanitizeImportedText(getFirst('grade_notes')) || null;

      validInputs.push({
        sourceFile: sheet.file,
        sheet: sheet.sheet,
        rowNumber: row.rowNumber,
        buyer: {
          external_code,
          name,
          normalized_name,
          type: typeRes.type,
          grade: gradeRes.grade,
          grade_notes,
          contact_person,
          phone: phoneParsed.primary,
          whatsapp: waParsed.primary || phoneParsed.primary,
          email,
          address,
          area: resolvedArea,
          city,
          gstin,
          drug_licence_no,
          active: true,
          source_files: [sheet.file],
        },
      });
    }
  }

  const deduped = dedupeBuyers(validInputs);
  reviewItems.push(...deduped.reviewItems);

  return {
    buyers: deduped.cleaned,
    reviewItems,
    inputCount,
    droppedCount,
    mergedCount: deduped.mergedCount,
  };
}

export interface CleanProductsOptions {
  lookups?: MargLookups;
  columnMapping?: Partial<Record<ProductField, string[]>>;
}

export function cleanProductSheets(
  sheets: ParsedSheet[],
  options: CleanProductsOptions = {}
): {
  products: CleanedProduct[];
  reviewItems: ReviewItem[];
  inputCount: number;
  droppedCount: number;
  mergedCount: number;
} {
  const lookups = options.lookups;
  const reviewItems: ReviewItem[] = [];
  const validInputs: ProductRowInput[] = [];
  let inputCount = 0;
  let droppedCount = 0;

  for (const sheet of sheets) {
    for (const sk of sheet.skippedRows) {
      reviewItems.push({
        source_file: sheet.file,
        sheet: sheet.sheet,
        row_number: sk.rowNumber,
        entity_type: 'product',
        action: 'dropped',
        reason: sk.reason,
        record_name: '',
        details: sk.raw,
      });
      droppedCount++;
    }

    const mapping = options.columnMapping || suggestProductMapping(sheet.headers);
    const isMargPro = sheet.headers.includes('PRODUCT') && sheet.headers.includes('RATEA');

    for (const row of sheet.rows) {
      inputCount++;
      const d = row.data;

      const getFirst = (field: ProductField): string => {
        const cols = mapping[field] || [];
        for (const col of cols) {
          const v = cleanText(d[col]);
          if (v) return v;
        }
        return '';
      };

      const rawName = sanitizeImportedText(
        isMargPro ? cleanText(d['PRODUCT']) || cleanText(d['BILLNAME']) : getFirst('name')
      );

      if (!rawName || rawName === '-BLANK-') {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'product',
          action: 'dropped',
          reason: 'Blank product name',
          record_name: '',
          details: '',
        });
        droppedCount++;
        continue;
      }

      if (NON_PHARMA_PRODUCT_RE.test(rawName)) {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'product',
          action: 'dropped',
          reason: 'Non-pharma overhead/asset item excluded from B2B catalogue',
          record_name: rawName,
          details: `CODE=${cleanText(d['CODE'])}`,
        });
        droppedCount++;
        continue;
      }

      // Company resolution
      const rawComp = sanitizeImportedText(isMargPro ? d['GCODE'] : getFirst('company'));
      let company: string | null = null;
      if (rawComp && lookups?.companies.has(rawComp)) {
        company = lookups.companies.get(rawComp)!;
      } else if (rawComp && rawComp !== '-BLANK-') {
        company = toTitleCase(rawComp);
      } else if (isMargPro && cleanText(d['FORMULANO'])) {
        const fComp = cleanText(d['FORMULANO']).split(/\s{2,}/)[0]?.trim();
        if (fComp && fComp !== '-BLANK-' && !/^\d/.test(fComp)) {
          company = toTitleCase(fComp);
        }
      }

      // Category / Salt resolution
      const rawCat = sanitizeImportedText(isMargPro ? d['GCODE3'] : getFirst('category'));
      let category: string | null = null;
      if (rawCat && lookups?.salts.has(rawCat)) {
        category = lookups.salts.get(rawCat)!;
      } else if (rawCat && rawCat !== '-BLANK-') {
        category = toTitleCase(rawCat);
      }

      // HSN resolution
      const rawHsn = sanitizeImportedText(isMargPro ? d['GCODE6'] : getFirst('hsn'));
      let hsn: string | null = null;
      if (rawHsn && lookups?.hsns.has(rawHsn)) {
        hsn = lookups.hsns.get(rawHsn)!;
      } else if (rawHsn && /^\d{4,8}$/.test(rawHsn)) {
        hsn = rawHsn;
      }

      // Pack
      const rawPack = sanitizeImportedText(isMargPro ? d['PACKING'] : getFirst('pack'));
      const pack = rawPack && rawPack !== '-BLANK-' ? rawPack.toUpperCase() : null;

      // MRP & Rate
      const mrp = normalizePrice(isMargPro ? d['MRP'] : getFirst('mrp'));
      let rate = normalizePrice(isMargPro ? d['RATEA'] : getFirst('rate'));

      if ((rate === null || rate <= 0) && isMargPro) {
        const fallbackRate =
          normalizePrice(d['RATEB']) ||
          normalizePrice(d['RATEC']) ||
          mrp;
        if (fallbackRate && fallbackRate > 0) {
          rate = fallbackRate;
          reviewItems.push({
            source_file: sheet.file,
            sheet: sheet.sheet,
            row_number: row.rowNumber,
            entity_type: 'product',
            action: 'guessed',
            reason: `RATEA was 0; used fallback rate (${rate}) from RATEB/RATEC/MRP`,
            record_name: rawName,
            details: `CODE=${cleanText(d['CODE'])}`,
          });
        }
      }

      if ((rate === null || rate <= 0) && (mrp === null || mrp <= 0)) {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'product',
          action: 'dropped',
          reason: 'Both MRP and Rate are 0 or missing',
          record_name: rawName,
          details: `CODE=${cleanText(d['CODE'])}`,
        });
        droppedCount++;
        continue;
      }

      // GST %
      let gst_percent = 0;
      if (isMargPro) {
        const igst = normalizeGstPercent(d['IGST']);
        const cgst = normalizeGstPercent(d['CGST']);
        gst_percent = igst > 0 ? igst : cgst * 2;
      } else {
        const rawGst = getFirst('gst_percent');
        gst_percent = normalizeGstPercent(rawGst);
        if (mapping.gst_percent?.[0]?.toLowerCase() === 'cgst' && gst_percent > 0 && gst_percent < 15) {
          gst_percent = gst_percent * 2;
        }
      }

      const stockRaw = isMargPro ? d['BALANCE'] : getFirst('stock');
      const stock_status = inferStockStatus(stockRaw);

      const name = toTitleCase(rawName);
      const normalized_name = buildNormalizedName(rawName);
      if (!normalized_name) {
        reviewItems.push({
          source_file: sheet.file,
          sheet: sheet.sheet,
          row_number: row.rowNumber,
          entity_type: 'product',
          action: 'dropped',
          reason: 'Normalized product name empty',
          record_name: rawName,
          details: '',
        });
        droppedCount++;
        continue;
      }

      validInputs.push({
        sourceFile: sheet.file,
        sheet: sheet.sheet,
        rowNumber: row.rowNumber,
        product: {
          external_code: sanitizeImportedText(getFirst('external_code')) || null,
          name,
          normalized_name,
          company,
          category,
          pack,
          hsn,
          mrp,
          rate: rate ?? mrp ?? 0,
          gst_percent,
          stock_status,
          active: true,
          source_files: [sheet.file],
        },
      });
    }
  }

  const deduped = dedupeProducts(validInputs);
  reviewItems.push(...deduped.reviewItems);

  return {
    products: deduped.cleaned,
    reviewItems,
    inputCount,
    droppedCount,
    mergedCount: deduped.mergedCount,
  };
}

function escapeCsvField(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function toCsv(headers: string[], rows: Record<string, unknown>[]): string {
  const lines = [headers.map(escapeCsvField).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvField(row[h])).join(','));
  }
  return lines.join('\r\n') + '\r\n';
}

export function discoverDataFiles(rootDir: string): string[] {
  const exts = new Set(['.csv', '.xlsx', '.xls']);
  const found: string[] = [];

  const scanDir = (dir: string, recursive: boolean) => {
    if (!fs.existsSync(dir)) return;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (
          recursive &&
          entry.name !== 'output' &&
          entry.name !== 'node_modules' &&
          entry.name !== '.next' &&
          !entry.name.startsWith('.')
        ) {
          scanDir(full, true);
        }
      } else if (exts.has(path.extname(entry.name).toLowerCase())) {
        found.push(full);
      }
    }
  };

  // Scan /data/buyers, /data/products, and /data recursively
  scanDir(path.join(rootDir, 'data'), true);
  // Also scan root directory non-recursively in case user placed Marg CSVs in project root
  scanDir(rootDir, false);

  return Array.from(new Set(found)).sort();
}

export function runFullCleaningPipeline(rootDir: string): {
  buyers: CleanedBuyer[];
  products: CleanedProduct[];
  reviewItems: ReviewItem[];
  summary: CleaningSummary;
} {
  const files = discoverDataFiles(rootDir);

  const saletypeSheets: ParsedSheet[] = [];
  const buyerSheets: ParsedSheet[] = [];
  const productSheets: ParsedSheet[] = [];

  for (const filePath of files) {
    const rel = path.relative(rootDir, filePath).replace(/\\/g, '/');
    const base = path.basename(filePath).toLowerCase();

    // Skip rate.csv (83k rows), transaction logs, binary support.csv, etc. from full entity parsing
    // Note: inspect-data.ts scans ALL files; pipeline cleans master buyer/product & lookup files.
    if (base === 'saletype.csv') {
      saletypeSheets.push(...parseWorkbookFile(filePath, rel));
    } else if (
      base === 'order.csv' ||
      rel.startsWith('data/buyers/')
    ) {
      buyerSheets.push(...parseWorkbookFile(filePath, rel));
    } else if (
      base === 'pro.csv' ||
      rel.startsWith('data/products/')
    ) {
      productSheets.push(...parseWorkbookFile(filePath, rel));
    }
  }

  const lookups = loadMargLookups(saletypeSheets);
  const buyerResult = cleanBuyerSheets(buyerSheets, { lookups });
  const productResult = cleanProductSheets(productSheets, { lookups });

  const reviewItems = [...buyerResult.reviewItems, ...productResult.reviewItems];
  const summary: CleaningSummary = {
    buyersInput: buyerResult.inputCount,
    buyersCleaned: buyerResult.buyers.length,
    buyersDropped: buyerResult.droppedCount,
    buyersMerged: buyerResult.mergedCount,
    productsInput: productResult.inputCount,
    productsCleaned: productResult.products.length,
    productsDropped: productResult.droppedCount,
    productsMerged: productResult.mergedCount,
    reviewItemsCount: reviewItems.length,
  };

  return {
    buyers: buyerResult.buyers,
    products: productResult.products,
    reviewItems,
    summary,
  };
}

export function writeCleaningOutputs(
  outDir: string,
  buyers: CleanedBuyer[],
  products: CleanedProduct[],
  reviewItems: ReviewItem[]
): void {
  fs.mkdirSync(outDir, { recursive: true });

  const buyerHeaders = [
    'external_code',
    'name',
    'normalized_name',
    'type',
    'grade',
    'grade_notes',
    'contact_person',
    'phone',
    'whatsapp',
    'email',
    'address',
    'area',
    'city',
    'gstin',
    'drug_licence_no',
    'active',
    'source_files',
  ];
  const buyerRows = buyers.map((b) => ({
    ...b,
    source_files: b.source_files.join('; '),
  }));
  fs.writeFileSync(path.join(outDir, 'cleaned-buyers.csv'), toCsv(buyerHeaders, buyerRows), 'utf8');

  const productHeaders = [
    'external_code',
    'name',
    'normalized_name',
    'company',
    'category',
    'pack',
    'hsn',
    'mrp',
    'rate',
    'gst_percent',
    'stock_status',
    'active',
    'source_files',
  ];
  const productRows = products.map((p) => ({
    ...p,
    source_files: p.source_files.join('; '),
  }));
  fs.writeFileSync(path.join(outDir, 'cleaned-products.csv'), toCsv(productHeaders, productRows), 'utf8');

  const reviewHeaders = [
    'source_file',
    'sheet',
    'row_number',
    'entity_type',
    'action',
    'reason',
    'record_name',
    'details',
  ];
  fs.writeFileSync(
    path.join(outDir, 'review-needed.csv'),
    toCsv(reviewHeaders, reviewItems as unknown as Record<string, unknown>[]),
    'utf8'
  );
}
