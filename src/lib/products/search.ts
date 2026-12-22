import { buildNormalizedName } from '@/lib/clean';
import {
  getCategoryMeta,
  ORDERED_CATEGORIES,
  resolveCategoryBySlug,
  UNCATEGORISED_CATEGORY,
} from '@/lib/categories/constants';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore, searchLocalProducts } from '@/lib/local-store';
import { getPublicAppSettings } from '@/lib/settings/public';
import { createAdminClient } from '@/lib/supabase/admin';
import type { PublicProduct, StockStatus } from '@/lib/supabase/types';

export type ProductSortOption =
  | 'relevance'
  | 'name_asc'
  | 'name_desc'
  | 'rate_asc'
  | 'rate_desc';

export interface ProductSearchResult {
  products: PublicProduct[];
  totalCount: number;
  page: number;
  pageSize: number;
  showRates: boolean;
  ratesRequireVerification: boolean;
}

interface RpcProductRow {
  id: string;
  name: string;
  company: string | null;
  category: string | null;
  pack: string | null;
  hsn: string | null;
  mrp: number | string | null;
  rate: number | string;
  gst_percent: number | string;
  stock_status: StockStatus;
  image_url?: string | null;
  image_thumb_url?: string | null;
  total_count?: number | string;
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

function mapRowToPublicProduct(r: RpcProductRow, canSeeRates: boolean): PublicProduct {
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
    mrp: r.mrp !== null && r.mrp !== undefined ? Number(r.mrp) : null,
    rate: canSeeRates ? Number(r.rate) : null,
    gst_percent: Number(r.gst_percent || 0),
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

export async function searchProductsPublic(params: {
  query?: string;
  company?: string;
  category?: string;
  stock?: string;
  hideOutOfStock?: boolean;
  sort?: ProductSortOption;
  page?: number;
  pageSize?: number;
  isVerifiedBuyer?: boolean;
}): Promise<ProductSearchResult> {
  const settings = await getPublicAppSettings();
  const canSeeRates = settings.showRates && Boolean(params.isVerifiedBuyer);
  const page = Math.max(1, params.page || 1);
  const pageSize = Math.min(100, Math.max(1, params.pageSize || 40));

  const resolvedCat = resolvePublicCategoryFilter(params.category);
  // Never allow public queries to filter by hidden internal 'Uncategorised' bucket
  if (resolvedCat.blocked) {
    return {
      products: [],
      totalCount: 0,
      page,
      pageSize,
      showRates: canSeeRates,
      ratesRequireVerification: settings.showRates && !params.isVerifiedBuyer,
    };
  }

  // Only allow rate sorting when buyer is allowed to view rates
  const rawSort = params.sort || 'relevance';
  const effectiveSort: ProductSortOption =
    !canSeeRates && (rawSort === 'rate_asc' || rawSort === 'rate_desc')
      ? 'name_asc'
      : rawSort;

  if (!isSupabaseConfigured()) {
    const local = searchLocalProducts({
      query: params.query,
      company: params.company,
      category: resolvedCat.category,
      stock: params.stock,
      hideOutOfStock: params.hideOutOfStock,
      sort: effectiveSort,
      page,
      pageSize,
      canSeeRates,
    });
    return {
      ...local,
      showRates: canSeeRates,
      ratesRequireVerification: settings.showRates && !params.isVerifiedBuyer,
    };
  }

  const supabase = createAdminClient();
  const q = buildNormalizedName(params.query || '');
  const hideOutOfStock = Boolean(params.hideOutOfStock) && !params.stock;
  const needsDirectQuery = hideOutOfStock || effectiveSort !== 'relevance';

  if (!needsDirectQuery) {
    const { data, error } = await supabase.rpc('search_products_public', {
      query_text: q,
      company_filter: params.company || null,
      category_filter: resolvedCat.category || null,
      stock_filter: params.stock || null,
      page_num: page,
      page_size: pageSize,
    });

    if (error) {
      throw new Error(`Product search failed: ${error.message}`);
    }

    const rows = (data || []) as RpcProductRow[];
    const totalCount = rows.length > 0 ? Number(rows[0].total_count || 0) : 0;
    const products = await attachPublicImages(
      supabase,
      rows.map((r) => mapRowToPublicProduct(r, canSeeRates))
    );

    return {
      products,
      totalCount,
      page,
      pageSize,
      showRates: canSeeRates,
      ratesRequireVerification: settings.showRates && !params.isVerifiedBuyer,
    };
  }

  // Direct query path supports hideOutOfStock (.neq out_of_stock) and custom sorting without DB schema edits
  let queryBuilder = supabase
    .from('products')
    .select('id, name, company, category, pack, hsn, mrp, rate, gst_percent, stock_status', {
      count: 'exact',
    })
    .eq('active', true);

  if (params.company) {
    queryBuilder = queryBuilder.eq('company', params.company);
  }
  if (resolvedCat.category) {
    queryBuilder = queryBuilder.eq('category', resolvedCat.category);
  }
  if (params.stock) {
    queryBuilder = queryBuilder.eq('stock_status', params.stock);
  } else if (hideOutOfStock) {
    queryBuilder = queryBuilder.neq('stock_status', 'out_of_stock');
  }

  if (q.length === 1) {
    queryBuilder = queryBuilder.ilike('normalized_name', `${q}%`);
  } else if (q.length >= 2) {
    const safeTokens = q
      .split(/\s+/)
      .map((t) => t.replace(/[%_,()]/g, ''))
      .filter(Boolean);
    if (safeTokens.length === 1) {
      const tok = safeTokens[0];
      queryBuilder = queryBuilder.or(`normalized_name.ilike.%${tok}%,company.ilike.%${tok}%`);
    } else {
      for (const tok of safeTokens) {
        queryBuilder = queryBuilder.ilike('normalized_name', `%${tok}%`);
      }
    }
  }

  if (effectiveSort === 'name_desc') {
    queryBuilder = queryBuilder.order('name', { ascending: false });
  } else if (effectiveSort === 'rate_asc') {
    queryBuilder = queryBuilder
      .order('rate', { ascending: true })
      .order('name', { ascending: true });
  } else if (effectiveSort === 'rate_desc') {
    queryBuilder = queryBuilder
      .order('rate', { ascending: false })
      .order('name', { ascending: true });
  } else {
    queryBuilder = queryBuilder.order('name', { ascending: true });
  }

  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  const { data, count, error } = await queryBuilder.range(from, to);

  if (error) {
    throw new Error(`Product search failed: ${error.message}`);
  }

  const rows = (data || []) as RpcProductRow[];
  const products = await attachPublicImages(
    supabase,
    rows.map((r) => mapRowToPublicProduct(r, canSeeRates))
  );
  return {
    products,
    totalCount: Number(count || 0),
    page,
    pageSize,
    showRates: canSeeRates,
    ratesRequireVerification: settings.showRates && !params.isVerifiedBuyer,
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
    const companies = Array.from(
      new Set(
        store.products
          .filter((p) => p.active && p.category === resolvedCat.category && p.company)
          .map((p) => String(p.company))
      )
    ).sort((a, b) => a.localeCompare(b));
    return {
      companies,
      categories: [...ORDERED_CATEGORIES],
    };
  }

  const supabase = createAdminClient();
  let compQuery = supabase
    .from('products')
    .select('company')
    .eq('active', true)
    .not('company', 'is', null);

  if (resolvedCat.category) {
    compQuery = compQuery.eq('category', resolvedCat.category);
  }

  const compRes = await compQuery.limit(5000);

  const companies = Array.from(
    new Set((compRes.data || []).map((r) => String(r.company)).filter(Boolean))
  ).sort((a, b) => a.localeCompare(b));

  return {
    companies,
    categories: [...ORDERED_CATEGORIES],
  };
}
