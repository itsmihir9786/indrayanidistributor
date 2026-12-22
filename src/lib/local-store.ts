import * as fs from 'fs';
import * as path from 'path';
import { buildNormalizedName } from '@/lib/clean';
import { classifyProduct } from '@/lib/categories/classify';
import { ORDERED_CATEGORIES, UNCATEGORISED_CATEGORY } from '@/lib/categories/constants';
import { loadCleanedBuyersCsv, loadCleanedProductsCsv } from '@/lib/import/csv-loader';
import type { SafeOrderView } from '@/lib/orders/create-order';
import { indexProductForSearch, rankSearchProducts } from '@/lib/products/rank';
import { normalizeSearchText } from '@/lib/products/search-normalize';
import { DEFAULT_SEARCH_SYNONYMS, type NormalizedSynonymPair } from '@/lib/products/synonyms';
import type {
  BuyerRow,
  ProductRow,
  PublicProduct,
} from '@/lib/supabase/types';

export interface LocalCallbackRequest {
  id: string;
  reference_code: string;
  buyer_id: string;
  buyer_name: string;
  phone: string;
  notes: string | null;
  cart_snapshot: unknown[];
  created_at: string;
}

export interface LocalRegistrationRequest {
  id: string;
  name: string;
  type: string;
  phone: string;
  city: string;
  created_at: string;
}

interface LocalStoreState {
  buyers: BuyerRow[];
  products: ProductRow[];
  companies: string[];
  categories: string[];
  ordersById: Map<string, { buyerId: string; order: SafeOrderView }>;
  nextOrderSeq: number;
  verificationFailures: Map<string, { count: number; lockedUntil: number | null }>;
  callbacks: LocalCallbackRequest[];
  registrations: LocalRegistrationRequest[];
}

declare global {
  // eslint-disable-next-line no-var
  var __indrayaniLocalStore: LocalStoreState | undefined;
}

function makeUuid(prefix: '1' | '2', index: number): string {
  const hex = (index + 1).toString(16).padStart(12, '0');
  const head = prefix === '1' ? 'b0000000-0000-4000-8000' : 'a0000000-0000-4000-8000';
  return `${head}-${hex}`;
}

function initLocalStore(): LocalStoreState {
  const dataDir = path.join(process.cwd(), 'data', 'output');
  const buyersCsv = path.join(dataDir, 'cleaned-buyers.csv');
  const productsCsv = path.join(dataDir, 'cleaned-products.csv');
  const nowIso = new Date().toISOString();

  const rawBuyers = fs.existsSync(buyersCsv) ? loadCleanedBuyersCsv(buyersCsv) : [];
  const rawProducts = fs.existsSync(productsCsv) ? loadCleanedProductsCsv(productsCsv) : [];

  const buyers: BuyerRow[] = rawBuyers.map((b, idx) => ({
    id: makeUuid('1', idx),
    external_code: b.external_code,
    name: b.name,
    normalized_name: b.normalized_name || buildNormalizedName(b.name),
    type: b.type,
    grade: b.grade,
    grade_notes: b.grade_notes,
    contact_person: b.contact_person,
    phone: b.phone,
    whatsapp: b.whatsapp,
    email: b.email,
    address: b.address,
    area: b.area,
    city: b.city,
    gstin: b.gstin,
    drug_licence_no: b.drug_licence_no,
    active: b.active,
    source_files: b.source_files,
    created_at: nowIso,
    updated_at: nowIso,
  }));

  const products: ProductRow[] = rawProducts.map((p, idx) => {
    const cls = classifyProduct({
      name: p.name,
      pack: p.pack,
      company: p.company,
      category: p.category,
    });
    return {
      id: makeUuid('2', idx),
      external_code: p.external_code,
      name: p.name,
      normalized_name: p.normalized_name || buildNormalizedName(p.name),
      company: p.company,
      category: cls.category,
      legacy_category: p.category,
      category_source: 'rule',
      category_confidence: cls.confidence,
      category_review_reason: cls.reviewReason,
      pack: p.pack,
      hsn: p.hsn,
      mrp: p.mrp,
      rate: p.rate,
      gst_percent: p.gst_percent,
      stock_status: p.stock_status,
      active: p.active,
      source_files: p.source_files,
      created_at: nowIso,
      updated_at: nowIso,
    };
  });

  const companies = Array.from(
    new Set(products.filter((p) => p.active && p.company).map((p) => String(p.company)))
  ).sort((a, b) => a.localeCompare(b));

  const categories = [...ORDERED_CATEGORIES];

  return {
    buyers,
    products,
    companies,
    categories,
    ordersById: new Map(),
    nextOrderSeq: 1,
    verificationFailures: new Map(),
    callbacks: [],
    registrations: [],
  };
}

export function getLocalStore(): LocalStoreState {
  if (!globalThis.__indrayaniLocalStore) {
    globalThis.__indrayaniLocalStore = initLocalStore();
  }
  return globalThis.__indrayaniLocalStore;
}

const LOCAL_DEFAULT_SYNONYMS: NormalizedSynonymPair[] = DEFAULT_SEARCH_SYNONYMS.map((s) => ({
  term: normalizeSearchText(s.term),
  alias: normalizeSearchText(s.alias),
})).filter((s) => s.term && s.alias);

export function searchLocalProducts(params: {
  query?: string;
  company?: string;
  category?: string;
  stock?: string;
  hideOutOfStock?: boolean;
  sort?: 'relevance' | 'name_asc' | 'name_desc';
  page?: number;
  pageSize?: number;
  showMrp?: boolean;
}): { products: PublicProduct[]; totalCount: number; page: number; pageSize: number } {
  const store = getLocalStore();
  const rawQuery = (params.query || '').trim();
  const hasSearchQuery = normalizeSearchText(rawQuery).length > 0;
  const company = params.company || '';
  const category = params.category || '';
  const stock = params.stock || '';
  // Searching explicitly by query includes out-of-stock items unless stock filter says otherwise
  const hideOutOfStock = !hasSearchQuery && Boolean(params.hideOutOfStock) && !stock;
  const sort = params.sort || 'relevance';
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize || 40));

  const filtered = store.products.filter((p) => {
    if (!p.active) return false;
    if (company && p.company !== company) return false;
    if (category && p.category !== category) return false;
    if (stock && p.stock_status !== stock) return false;
    if (hideOutOfStock && p.stock_status === 'out_of_stock') return false;
    return true;
  });

  let ordered: ProductRow[];
  if (!hasSearchQuery) {
    ordered = [...filtered].sort((a, b) => {
      if (sort === 'name_desc') return b.name.localeCompare(a.name);
      if (sort === 'name_asc') return a.name.localeCompare(b.name);
      const sa = a.stock_status === 'out_of_stock' ? 2 : a.stock_status === 'limited' ? 1 : 0;
      const sb = b.stock_status === 'out_of_stock' ? 2 : b.stock_status === 'limited' ? 1 : 0;
      if (sa !== sb) return sa - sb;
      return a.name.localeCompare(b.name);
    });
  } else {
    const indexed = filtered.map((p) => indexProductForSearch(p));
    ordered = rankSearchProducts(indexed, rawQuery, LOCAL_DEFAULT_SYNONYMS, sort);
  }

  const totalCount = ordered.length;
  const offset = (page - 1) * pageSize;
  const slice = ordered.slice(offset, offset + pageSize);

  const products: PublicProduct[] = slice.map((p) => ({
    id: p.id,
    name: p.name,
    company: p.company,
    category:
      p.category && p.category.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
        ? p.category
        : null,
    pack: p.pack,
    hsn: p.hsn,
    mrp: params.showMrp ? p.mrp : null,
    stock_status: p.stock_status,
    image_url: p.image_url ?? null,
    image_thumb_url: p.image_thumb_url ?? null,
  }));

  return { products, totalCount, page, pageSize };
}
