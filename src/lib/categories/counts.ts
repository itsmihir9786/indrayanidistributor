import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { createAdminClient } from '@/lib/supabase/admin';
import { classifyProduct } from './classify';
import { CATEGORY_METADATA, type CategoryMeta } from './constants';

export interface PublicCategoryTile extends CategoryMeta {
  inStockCount: number;
}

export async function getPublicCategoryCounts(): Promise<PublicCategoryTile[]> {
  if (!isSupabaseConfigured()) {
    const store = getLocalStore();
    const counts = new Map<string, number>();
    for (const p of store.products) {
      if (!p.active || p.stock_status !== 'in_stock') continue;
      const cat = p.category || classifyProduct(p).category;
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return CATEGORY_METADATA.map((meta) => ({
      ...meta,
      inStockCount: counts.get(meta.name) || 0,
    }));
  }

  const supabase = createAdminClient();

  try {
    const { data, error } = await supabase.rpc('get_public_category_counts');
    if (!error && Array.isArray(data) && data.length > 0) {
      const countByName = new Map<string, number>();
      for (const row of data as { name: string; in_stock_count: number | string }[]) {
        countByName.set(String(row.name), Number(row.in_stock_count || 0));
      }
      return CATEGORY_METADATA.map((meta) => ({
        ...meta,
        inStockCount: countByName.get(meta.name) || 0,
      }));
    }
  } catch {
    // Fallback if migration 0005 has not been applied yet
  }

  // Fallback aggregation across active in-stock products
  const counts = new Map<string, number>();
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data, error } = await supabase
      .from('products')
      .select('category')
      .eq('active', true)
      .eq('stock_status', 'in_stock')
      .range(from, from + pageSize - 1);

    if (error || !data) break;
    for (const r of data) {
      const cat = String(r.category || '');
      if (cat) counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    if (data.length < pageSize) break;
    from += pageSize;
  }

  return CATEGORY_METADATA.map((meta) => ({
    ...meta,
    inStockCount: counts.get(meta.name) || 0,
  }));
}
