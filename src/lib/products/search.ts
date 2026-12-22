import {
  getCategoryMeta,
  ORDERED_CATEGORIES,
  resolveCategoryBySlug,
  UNCATEGORISED_CATEGORY,
} from '@/lib/categories/constants';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore, searchLocalProducts } from '@/lib/local-store';
import {
  indexProductForSearch,
  rankSearchProducts,
  type IndexedProduct,
} from '@/lib/products/rank';
import { normalizeSearchText } from '@/lib/products/search-normalize';
import { loadActiveSynonymPairs } from '@/lib/products/synonyms';
import { getPublicAppSettings } from '@/lib/settings/public';
import { createAdminClient } from '@/lib/supabase/admin';
import type { PublicProduct, StockStatus } from '@/lib/supabase/types';

export type ProductSortOption = 'relevance' | 'name_asc' | 'name_desc';

export interface ProductSearchResult {
  products: PublicProduct[];
  totalCount: number;
  page: number;
  pageSize: number;
  showMrp: boolean;
  showOutOfStock: boolean;
}

interface SafeProductRow {
  id: string;
  name: string;
  company: string | null;
  category: string | null;
  legacy_category?: string | null;
  pack: string | null;
  hsn: string | null;
  mrp?: number | string | null;
  stock_status: StockStatus;
  image_url?: string | null;
  image_thumb_url?: string | null;
}

// Short-lived in-memory search index across all active public products (excludes rates/GST completely)
let cachedSearchIndex: IndexedProduct<SafeProductRow>[] | null = null;
let cachedSearchIncludeMrp = false;
let cachedSearchExpiresAt = 0;

export function invalidatePublicSearchCache() {
  cachedSearchIndex = null;
  cachedSearchExpiresAt = 0;
}

function resolvePublicCategoryFilter(rawCategory?: string): {
  blocked: boolean;
  category: string;
} {
  const trimmed = (rawCategory || '').trim();
  if (!trimmed) return { blocked: false, category: '' };
  if (trimmed.toLowerCase() === UNCATEGORISED_CATEGORY.toLowerCase()) {
    return { blocked: true, category: '' };
  }
  const bySlug = resolveCategoryBySlug(trimmed);
  if (bySlug) return { blocked: false, category: bySlug };
  const byName = getCategoryMeta(trimmed);
  if (byName) return { blocked: false, category: byName.name };
  return { blocked: false, category: trimmed };
}

function mapRowToPublicProduct(r: SafeProductRow, showMrp: boolean): PublicProduct {
  return {
    id: String(r.id),
    name: String(r.name),
    company: r.company ? String(r.company) : null,
    category:
      r.category && String(r.category).toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
        ? String(r.category)
        : null,
    pack: r.pack ? String(r.pack) : null,
    hsn: r.hsn ? String(r.hsn) : null,
    mrp: showMrp && r.mrp !== null && r.mrp !== undefined ? Number(r.mrp) : null,
    stock_status: r.stock_status,
    image_url: r.image_url ? String(r.image_url) : null,
    image_thumb_url: r.image_thumb_url ? String(r.image_thumb_url) : null,
  };
}

async function attachPublicImages(
  supabase: ReturnType<typeof createAdminClient>,
  products: PublicProduct[]
): Promise<PublicProduct[]> {
  if (products.length === 0) return products;
  try {
    const ids = products.map((p) => p.id);
    const { data, error } = await supabase
      .from('products')
      .select('id, image_url, image_thumb_url')
      .in('id', ids);
    if (error || !Array.isArray(data)) return products;

    const map = new Map<string, { image_url: string | null; image_thumb_url: string | null }>();
    for (const row of data as { id: string; image_url?: string | null; image_thumb_url?: string | null }[]) {
      map.set(String(row.id), {
        image_url: row.image_url ? String(row.image_url) : null,
        image_thumb_url: row.image_thumb_url ? String(row.image_thumb_url) : null,
      });
    }
    return products.map((p) => {
      const imgs = map.get(p.id);
      if (!imgs) return p;
      return {
        ...p,
        image_url: imgs.image_url,
        image_thumb_url: imgs.image_thumb_url,
      };
    });
  } catch {
    return products;
  }
}

async function loadIndexedCatalog(
  supabase: ReturnType<typeof createAdminClient>,
  showMrp: boolean
): Promise<IndexedProduct<SafeProductRow>[]> {
  if (
    cachedSearchIndex &&
    cachedSearchIncludeMrp === showMrp &&
    Date.now() < cachedSearchExpiresAt
  ) {
    return cachedSearchIndex;
  }

  // Explicit public-safe column list: NEVER select rate or gst_percent
  const safeCols = showMrp
    ? 'id, name, company, category, legacy_category, pack, hsn, mrp, stock_status'
    : 'id, name, company, category, legacy_category, pack, hsn, stock_status';

  const allRows: SafeProductRow[] = [];
  const batchSize = 1000;

  for (let offset = 0; offset < 10000; offset += batchSize) {
    const { data, error } = await supabase
      .from('products')
      .select(safeCols)
      .eq('active', true)
      .order('name', { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (error) {
      throw new Error(`Product search failed: ${error.message}`);
    }

    const batch = ((data || []) as unknown) as SafeProductRow[];
    allRows.push(...batch);
    if (batch.length < batchSize) break;
  }

  const indexed = allRows.map((row) => indexProductForSearch(row));
  // Only cache when we appear to have loaded a real dataset (> 5 rows), avoiding cross-test cache leaks in mocks
  if (indexed.length > 5) {
    cachedSearchIndex = indexed;
    cachedSearchIncludeMrp = showMrp;
    cachedSearchExpiresAt = Date.now() + 45_000;
  }

  return indexed;
}

export async function searchProductsPublic(params: {
  query?: string;
  company?: string;
  category?: string;
  stock?: string;
  hideOutOfStock?: boolean;
  sort?: ProductSortOption;
  page?: number;
  pageSize?: number;
}): Promise<ProductSearchResult> {
  const settings = await getPublicAppSettings();
  const showMrp = settings.showMrp;
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize || 40));

  const resolvedCat = resolvePublicCategoryFilter(params.category);
  if (resolvedCat.blocked) {
    return {
      products: [],
      totalCount: 0,
      page,
      pageSize,
      showMrp,
      showOutOfStock: settings.showOutOfStock,
    };
  }

  const effectiveSort: ProductSortOption =
    params.sort === 'name_desc'
      ? 'name_desc'
      : params.sort === 'name_asc'
        ? 'name_asc'
        : 'relevance';

  const rawQuery = (params.query || '').trim();
  const normalizedQuery = normalizeSearchText(rawQuery);
  const hasSearchQuery = normalizedQuery.length > 0;

  // Searching by query includes out-of-stock items so buyers can request unavailable medicines;
  // browsing by category (empty query) respects hideOutOfStock and settings.showOutOfStock.
  const hideOutOfStock =
    !hasSearchQuery &&
    (!settings.showOutOfStock || Boolean(params.hideOutOfStock)) &&
    !params.stock;

  if (!isSupabaseConfigured()) {
    const local = searchLocalProducts({
      query: rawQuery,
      company: params.company,
      category: resolvedCat.category,
      stock: params.stock,
      hideOutOfStock,
      sort: effectiveSort,
      page,
      pageSize,
      showMrp,
    });
    return {
      ...local,
      showMrp,
      showOutOfStock: hasSearchQuery ? true : settings.showOutOfStock,
    };
  }

  const supabase = createAdminClient();

  if (hasSearchQuery) {
    const [indexedCatalog, synonymPairs] = await Promise.all([
      loadIndexedCatalog(supabase, showMrp),
      loadActiveSynonymPairs(),
    ]);

    const scopedCatalog = indexedCatalog.filter((entry) => {
      const p = entry.raw;
      if (params.company && p.company !== params.company) return false;
      if (resolvedCat.category && p.category !== resolvedCat.category) return false;
      if (params.stock && p.stock_status !== params.stock) return false;
      return true;
    });

    const ranked = rankSearchProducts(
      scopedCatalog,
      rawQuery,
      synonymPairs,
      effectiveSort
    );

    const from = (page - 1) * pageSize;
    const pagedRows = ranked.slice(from, from + pageSize);
    const products = await attachPublicImages(
      supabase,
      pagedRows.map((r) => mapRowToPublicProduct(r, showMrp))
    );

    return {
      products,
      totalCount: ranked.length,
      page,
      pageSize,
      showMrp,
      showOutOfStock: true,
    };
  }

  // Empty query (category / all-products browse): use paginated DB query directly
  // Explicit public-safe column list: NEVER select rate or gst_percent
  const safeCols = showMrp
    ? 'id, name, company, category, pack, hsn, mrp, stock_status'
    : 'id, name, company, category, pack, hsn, stock_status';

  let queryBuilder = supabase
    .from('products')
    .select(safeCols, { count: 'exact' })
    .eq('active', true);

  if (params.company) {
    queryBuilder = queryBuilder.eq('company', params.company);
  }
  if (resolvedCat.category) {
    queryBuilder = queryBuilder.eq('category', resolvedCat.category);
  }

  if (params.stock) {
    if (params.stock === 'out_of_stock' && !settings.showOutOfStock) {
      return {
        products: [],
        totalCount: 0,
        page,
        pageSize,
        showMrp,
        showOutOfStock: settings.showOutOfStock,
      };
    }
    queryBuilder = queryBuilder.eq('stock_status', params.stock);
  } else if (hideOutOfStock) {
    queryBuilder = queryBuilder.neq('stock_status', 'out_of_stock');
  }

  if (effectiveSort === 'name_desc') {
    queryBuilder = queryBuilder.order('name', { ascending: false });
  } else {
    queryBuilder = queryBuilder
      .order('stock_status', { ascending: true })
      .order('name', { ascending: true });
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, count, error } = await queryBuilder.range(from, to);

  if (error) {
    throw new Error(`Product search failed: ${error.message}`);
  }

  const rows = ((data || []) as unknown) as SafeProductRow[];
  const products = await attachPublicImages(
    supabase,
    rows.map((r) => mapRowToPublicProduct(r, showMrp))
  );

  return {
    products,
    totalCount: Number(count || 0),
    page,
    pageSize,
    showMrp,
    showOutOfStock: settings.showOutOfStock,
  };
}

export async function getProductFacets(rawCategory?: string): Promise<{
  companies: string[];
  categories: string[];
}> {
  const resolvedCat = resolvePublicCategoryFilter(rawCategory);
  if (resolvedCat.blocked) {
    return {
      companies: [],
      categories: [...ORDERED_CATEGORIES],
    };
  }

  if (!isSupabaseConfigured()) {
    const store = getLocalStore();
    if (!resolvedCat.category) {
      return {
        companies: store.companies,
        categories: [...ORDERED_CATEGORIES],
      };
    }
    const filteredCompanies = Array.from(
      new Set(
        store.products
          .filter(
            (p) =>
              p.active &&
              p.company &&
              p.category?.toLowerCase() === resolvedCat.category.toLowerCase()
          )
          .map((p) => String(p.company))
      )
    ).sort((a, b) => a.localeCompare(b));
    return {
      companies: filteredCompanies,
      categories: [...ORDERED_CATEGORIES],
    };
  }

  const supabase = createAdminClient();
  let query = supabase
    .from('products')
    .select('company')
    .eq('active', true)
    .not('company', 'is', null);

  if (resolvedCat.category) {
    query = query.eq('category', resolvedCat.category);
  }

  const { data } = await query.limit(5000);
  const companies = Array.from(
    new Set((data || []).map((r) => String(r.company)).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  return {
    companies,
    categories: [...ORDERED_CATEGORIES],
  };
}
