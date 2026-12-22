import { beforeEach, describe, expect, it, vi } from 'vitest';
import { classifyProduct, shouldPreserveManualCategory } from '../classify';
import {
  CATEGORY_METADATA,
  ORDERED_CATEGORIES,
  resolveCategoryBySlug,
  UNCATEGORISED_CATEGORY,
} from '../constants';

const ORIGINAL_ENV = { ...process.env };

describe('Stage 1: 18 Official Categories & Classifier', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  it('defines the exact 18 categories in order with working slug resolution', () => {
    expect(ORDERED_CATEGORIES).toEqual([
      'Loose tablet',
      'Tablet',
      'Syrup',
      'Injection 2ml',
      'Injection 30 ml',
      'Iv 100 ml',
      'Injection antibiotics',
      'Syringes',
      'Needles',
      'Gloves',
      'Diaper',
      'Rehab',
      'Cream',
      'Salines',
      'Spray',
      'Surgical',
      'Dressing',
      'Sutures',
    ]);
    expect(CATEGORY_METADATA).toHaveLength(18);
    expect(resolveCategoryBySlug('loose-tablet')).toBe('Loose tablet');
    expect(resolveCategoryBySlug('injection-30-ml')).toBe('Injection 30 ml');
    expect(resolveCategoryBySlug('iv-100-ml')).toBe('Iv 100 ml');
    expect(resolveCategoryBySlug('uncategorised')).toBeNull();
  });

  it('classifies representative products across all 18 categories without false positives', () => {
    expect(classifyProduct({ name: 'Santron (Ondem) TAB', pack: '100S' }).category).toBe(
      'Loose tablet'
    );
    expect(classifyProduct({ name: 'Dexamethasone TAB (R)', pack: '100*100' }).category).toBe(
      'Loose tablet'
    );
    expect(classifyProduct({ name: 'C-Let O 200 TAB', pack: '20S' }).category).toBe('Tablet');
    expect(classifyProduct({ name: 'Thyrobless-25TAB', pack: '20S' }).category).toBe('Tablet');

    // Oral tablet with missing pack stays in Tablet and flags for review (does not guess Loose tablet)
    const unclearTab = classifyProduct({ name: 'Azizoom 250 TAB', pack: null });
    expect(unclearTab.category).toBe('Tablet');
    expect(unclearTab.needsReview).toBe(true);
    expect(unclearTab.confidence).toBeLessThan(0.72);

    expect(classifyProduct({ name: 'Emitin 30ML SYP', pack: null }).category).toBe('Syrup');
    expect(classifyProduct({ name: 'C Tin Plus Suspn', pack: '60ML' }).category).toBe('Syrup');

    expect(classifyProduct({ name: 'Lupipara 2ML INJ', pack: '2ML' }).category).toBe(
      'Injection 2ml'
    );
    expect(classifyProduct({ name: 'Atropine 1ML INJ', pack: null }).category).toBe(
      'Injection 2ml'
    );
    expect(classifyProduct({ name: 'Neurovon 30ML INJ', pack: '30ML' }).category).toBe(
      'Injection 30 ml'
    );
    expect(classifyProduct({ name: 'Hetrofol 10ML INJ', pack: '10ML' }).category).toBe(
      'Injection 30 ml'
    );

    // Injection without ml size goes to Uncategorised & is flagged for review
    const noMlInj = classifyProduct({
      name: 'Pantozen 40MG INJ',
      pack: '20S',
      category: 'Pantaprozole INJ',
    });
    expect(noMlInj.category).toBe(UNCATEGORISED_CATEGORY);
    expect(noMlInj.needsReview).toBe(true);

    expect(classifyProduct({ name: 'Tamolgan IV 100ML', pack: '25S' }).category).toBe('Iv 100 ml');
    expect(
      classifyProduct({
        name: 'Guficefta 500MG INJ',
        pack: null,
        legacy_category: 'Ceftriaxone 500MG INJ',
      }).category
    ).toBe('Injection antibiotics');
    // Oral antibiotic tablet stays in Tablet, not Injection antibiotics
    expect(classifyProduct({ name: 'Azithromycin 500MG TAB', pack: '10S' }).category).toBe('Tablet');

    expect(classifyProduct({ name: 'Insulin Syringe 40U', pack: '10' }).category).toBe('Syringes');
    expect(classifyProduct({ name: 'Scalp Vein 22G (Hmd)', pack: '50S' }).category).toBe('Needles');
    expect(classifyProduct({ name: 'Surgicare Gloves 7.0', pack: '25' }).category).toBe('Gloves');
    expect(classifyProduct({ name: 'Diaper (XL) (Romsons)', pack: '10PC' }).category).toBe('Diaper');
    // Pantoprazole must never false-match "pant" in Diaper
    expect(classifyProduct({ name: 'Pantosec 40 TAB', pack: '20S' }).category).toBe('Tablet');

    // Knee Cap must go to Rehab, not Tablet ("cap")
    expect(classifyProduct({ name: 'Knee CAP Hinged (Mede)', pack: 'XL' }).category).toBe('Rehab');
    expect(classifyProduct({ name: 'Ls Belt Contoured (Tynor)', pack: 'XL' }).category).toBe('Rehab');

    expect(classifyProduct({ name: 'Omnigel 20GM', pack: '20GM' }).category).toBe('Cream');
    expect(classifyProduct({ name: 'Ns 3% 100ML (Lifecare)', pack: null }).category).toBe('Salines');
    expect(classifyProduct({ name: 'Rl 500ML (Ihl)', pack: '25S' }).category).toBe('Salines');
    expect(classifyProduct({ name: 'Nosiprime-S Saline Nasal Spray', pack: '1X20 ML' }).category).toBe(
      'Spray'
    );
    expect(classifyProduct({ name: 'Silko Cath 14NO (Rom)', pack: null }).category).toBe('Surgical');
    expect(classifyProduct({ name: 'Jms Tape (Loose)', pack: '12S' }).category).toBe('Dressing');
    expect(classifyProduct({ name: 'Prolene Nw018/0-3/Rc', pack: '12' }).category).toBe('Sutures');

    expect(classifyProduct({ name: 'Mystery Item Xyz', pack: null }).category).toBe(
      UNCATEGORISED_CATEGORY
    );
  });

  it('never overwrites manual category on re-run', async () => {
    expect(shouldPreserveManualCategory({ category_source: 'manual' })).toBe(true);
    expect(shouldPreserveManualCategory({ category_source: 'rule' })).toBe(false);

    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

    const updatedIds: string[] = [];
    let neqFilterCalled = false;

    vi.doMock('@/lib/supabase/server', () => ({
      getAuthenticatedAdmin: async () => ({ id: 'admin-1', email: 'admin@example.com' }),
    }));
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'category_rules') {
            return {
              select: () => ({
                eq: () => ({
                  order: async () => ({ data: [], error: null }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: () => ({
                neq: (_col: string, val: string) => {
                  if (val === 'manual') neqFilterCalled = true;
                  return {
                    or: () => ({
                      limit: async () => ({
                        data: [
                          {
                            id: 'rule-uncat-1',
                            name: 'Paracetamol 650 TAB',
                            pack: '10S',
                            company: 'Cipla',
                            category: 'Uncategorised',
                            legacy_category: null,
                            category_source: 'rule',
                          },
                          {
                            id: 'manual-uncat-2',
                            name: 'Paracetamol 500 TAB',
                            pack: '10S',
                            company: 'Cipla',
                            category: 'Uncategorised',
                            legacy_category: null,
                            category_source: 'manual',
                          },
                        ],
                        error: null,
                      }),
                    }),
                  };
                },
              }),
              update: () => ({
                eq: (_col: string, id: string) => ({
                  neq: async (_col2: string, val2: string) => {
                    if (val2 === 'manual') updatedIds.push(id);
                    return { error: null };
                  },
                }),
              }),
            };
          }
          return {};
        },
      }),
    }));

    const { POST } = await import('@/app/api/admin/category-rules/rerun/route');
    const res = await POST();
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(neqFilterCalled).toBe(true);
    expect(updatedIds).toEqual(['rule-uncat-1']);
    expect(updatedIds).not.toContain('manual-uncat-2');
    expect(json.updated).toBe(1);
  });

  it('never shows hidden Uncategorised to buyers in facets, search results, or homepage tiles', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { show_rates: true, require_phone_verification: true, shop_name: 'Indrayani' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            const sampleProduct = {
              id: 'p-1',
              name: 'Mystery Item',
              company: 'Cipla',
              category: 'Uncategorised',
              pack: null,
              hsn: null,
              stock_status: 'in_stock',
            };
            return {
              select: (cols: string) => {
                if (cols === 'company') {
                  return {
                    eq: () => ({
                      not: () => ({
                        limit: async () => ({ data: [{ company: 'Cipla' }], error: null }),
                      }),
                    }),
                  };
                }
                if (cols.includes('image_url')) {
                  return { in: async () => ({ data: [], error: null }) };
                }
                const chain = {
                  eq: () => chain,
                  neq: () => chain,
                  ilike: () => chain,
                  or: () => chain,
                  order: () => chain,
                  range: async () => ({ data: [sampleProduct], count: 1, error: null }),
                };
                return chain;
              },
            };
          }
          return {};
        },
        rpc: async (fn: string) => {
          if (fn === 'search_products_public') {
            return {
              data: [
                {
                  id: 'p-1',
                  name: 'Mystery Item',
                  company: 'Cipla',
                  category: 'Uncategorised',
                  pack: null,
                  hsn: null,
                  mrp: 100,
                  rate: 80,
                  gst_percent: 5,
                  stock_status: 'in_stock',
                  total_count: 1,
                },
              ],
              error: null,
            };
          }
          if (fn === 'get_public_category_counts') {
            return {
              data: [
                { name: 'Tablet', slug: 'tablet', sort_order: 2, icon_name: 'tablet', in_stock_count: 120 },
                { name: 'Uncategorised', slug: 'uncategorised', sort_order: 99, icon_name: null, in_stock_count: 50 },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
      }),
    }));

    const { getProductFacets, searchProductsPublic } = await import('@/lib/products/search');
    const { getPublicCategoryCounts } = await import('../counts');

    const facets = await getProductFacets();
    expect(facets.categories).toEqual([...ORDERED_CATEGORIES]);
    expect(facets.categories).not.toContain(UNCATEGORISED_CATEGORY);

    const blockedFilterRes = await searchProductsPublic({ category: UNCATEGORISED_CATEGORY });
    expect(blockedFilterRes.products).toEqual([]);
    expect(blockedFilterRes.totalCount).toBe(0);

    const searchRes = await searchProductsPublic({ query: 'mystery' });
    expect(searchRes.products[0].category).toBeNull();
    expect(JSON.stringify(searchRes)).not.toContain(UNCATEGORISED_CATEGORY);

    const tiles = await getPublicCategoryCounts();
    expect(tiles).toHaveLength(18);
    expect(tiles.map((t) => t.name)).toEqual([...ORDERED_CATEGORIES]);
    expect(tiles.some((t) => (t.name as string) === UNCATEGORISED_CATEGORY)).toBe(false);
    expect(tiles[1]).toMatchObject({ name: 'Tablet', inStockCount: 120 });
  });

  it('resolves category slugs, defaults pageSize to 40, hides out-of-stock when requested, and never exposes rates', async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;

    const { searchProductsPublic } = await import('@/lib/products/search');

    const syrupRes = await searchProductsPublic({
      category: 'syrup',
      hideOutOfStock: true,
      sort: 'name_asc',
    });

    expect(syrupRes.pageSize).toBe(40);
    expect(syrupRes.showMrp).toBe(false);
    expect(syrupRes.products.every((p) => !('rate' in p) && !('gst_percent' in p))).toBe(true);
    expect(syrupRes.products.every((p) => p.stock_status !== 'out_of_stock')).toBe(true);

    const names = syrupRes.products.map((p) => p.name);
    const sortedNames = [...names].sort((a, b) => a.localeCompare(b));
    expect(names).toEqual(sortedNames);

    const blockedRes = await searchProductsPublic({ category: 'uncategorised' });
    expect(blockedRes.products).toEqual([]);
    expect(blockedRes.totalCount).toBe(0);
  });
});
