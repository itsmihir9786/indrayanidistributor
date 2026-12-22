import * as fs from 'fs';
import * as path from 'path';
import { buildNormalizedName, trigramSimilarity } from '@/lib/clean';
import { classifyProduct } from '@/lib/categories/classify';
import { ORDERED_CATEGORIES, UNCATEGORISED_CATEGORY } from '@/lib/categories/constants';
import { loadCleanedBuyersCsv, loadCleanedProductsCsv } from '@/lib/import/csv-loader';
import type { SafeOrderView } from '@/lib/orders/create-order';
import type {
  BuyerRow,
  ProductRow,
  PublicProduct,
  StockStatus,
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

export function searchLocalProducts(params: {
  query?: string;
  company?: string;
  category?: string;
  stock?: string;
  hideOutOfStock?: boolean;
  sort?: 'relevance' | 'name_asc' | 'name_desc' | 'rate_asc' | 'rate_desc';
  page?: number;
  pageSize?: number;
  canSeeRates: boolean;
}): { products: PublicProduct[]; totalCount: number; page: number; pageSize: number } {
  const store = getLocalStore();
  const q = buildNormalizedName(params.query || '');
  const company = params.company || '';
  const category = params.category || '';
  const stock = params.stock || '';
  const hideOutOfStock = Boolean(params.hideOutOfStock) && !stock;
  const sort = params.sort || 'relevance';
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize || 40));

  const matched: { product: ProductRow; score: number }[] = [];

  for (const p of store.products) {
    if (!p.active) continue;
    if (company && p.company !== company) continue;
    if (category && p.category !== category) continue;
    if (stock && p.stock_status !== stock) continue;
    if (hideOutOfStock && p.stock_status === 'out_of_stock') continue;

    if (!q) {
      matched.push({ product: p, score: 0 });
      continue;
    }

    const norm = p.normalized_name;
    const compLow = (p.company || '').toLowerCase();
    const catLow = (p.category || '').toLowerCase();

    let hit = false;
    let score = 0;

    if (q.length === 1) {
      hit = norm.startsWith(q);
      if (hit) score = 1;
    } else {
      if (norm.startsWith(q)) {
        hit = true;
        score += 2.0;
      } else if (norm.includes(` ${q}`)) {
        hit = true;
        score += 1.2;
      } else if (norm.includes(q)) {
        hit = true;
        score += 0.9;
      } else if (compLow.includes(q) || catLow.includes(q)) {
        hit = true;
        score += 0.6;
      }

      const sim = trigramSimilarity(norm, q);
      if (sim >= 0.16) {
        hit = true;
        score += sim;
      }
    }

    if (hit) {
      matched.push({ product: p, score });
    }
  }

  const stockOrder: Record<StockStatus, number> = {
    in_stock: 0,
    limited: 1,
    out_of_stock: 2,
  };

  matched.sort((a, b) => {
    if (sort === 'name_asc') return a.product.name.localeCompare(b.product.name);
    if (sort === 'name_desc') return b.product.name.localeCompare(a.product.name);
    if (sort === 'rate_asc' && params.canSeeRates) {
      return a.product.rate - b.product.rate || a.product.name.localeCompare(b.product.name);
    }
    if (sort === 'rate_desc' && params.canSeeRates) {
      return b.product.rate - a.product.rate || a.product.name.localeCompare(b.product.name);
    }
    if (Math.abs(b.score - a.score) > 0.001) return b.score - a.score;
    const sa = stockOrder[a.product.stock_status] ?? 0;
    const sb = stockOrder[b.product.stock_status] ?? 0;
    if (sa !== sb) return sa - sb;
    return a.product.name.localeCompare(b.product.name);
  });

  const totalCount = matched.length;
  const offset = (page - 1) * pageSize;
  const slice = matched.slice(offset, offset + pageSize);

  const products: PublicProduct[] = slice.map(({ product: p }) => ({
    id: p.id,
    name: p.name,
    company: p.company,
    category:
      p.category && p.category.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
        ? p.category
        : null,
    pack: p.pack,
    hsn: p.hsn,
    mrp: p.mrp,
    rate: params.canSeeRates ? p.rate : null,
    gst_percent: p.gst_percent,
    stock_status: p.stock_status,
    image_url: p.image_url ?? null,
    image_thumb_url: p.image_thumb_url ?? null,
  }));

  return { products, totalCount, page, pageSize };
}
