import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BUYER_SESSION_COOKIE, createSignedBuyerToken } from '@/lib/auth/buyer-session';
import { indexProductForSearch, rankSearchProducts } from '../rank';
import { normalizeSearchText, trigramSimilarity } from '../search-normalize';
import { DEFAULT_SEARCH_SYNONYMS } from '../synonyms';

const NORMALIZED_SYNONYMS = DEFAULT_SEARCH_SYNONYMS.map((s) => ({
  term: normalizeSearchText(s.term),
  alias: normalizeSearchText(s.alias),
}));

const SAMPLE_CATALOG = [
  {
    id: 'p1',
    name: 'Paraboost 650 TAB',
    company: 'Alkem',
    category: 'Tablet',
    legacy_category: 'Paracetamol TAB',
    pack: '30S',
    hsn: '3004',
    mrp: 45,
    stock_status: 'in_stock' as const,
  },
  {
    id: 'p2',
    name: 'Paracip 500MG TAB',
    company: 'Cipla',
    category: 'Tablet',
    legacy_category: 'Paracetamol TAB',
    pack: '60S',
    hsn: '3004',
    mrp: 30,
    stock_status: 'in_stock' as const,
  },
  {
    id: 'p3',
    name: 'Calpol 500 TAB',
    company: 'Glenboots',
    category: 'Loose tablet',
    legacy_category: 'Paracetamol L TAB',
    pack: '1000S',
    hsn: '3004',
    mrp: 500,
    stock_status: 'out_of_stock' as const,
  },
  {
    id: 'p4',
    name: 'Dologesic Sp TAB',
    company: 'Micro Labs',
    category: 'Tablet',
    legacy_category: 'Diclofenac Potassium & Paracetamol & Ser',
    pack: '20',
    hsn: '3004',
    mrp: 80,
    stock_status: 'in_stock' as const,
  },
  {
    id: 'p5',
    name: 'Neomol IV 100ML',
    company: 'Neon',
    category: 'Iv 100 ml',
    legacy_category: 'Paracetamol IV',
    pack: '1',
    hsn: '3004',
    mrp: 120,
    stock_status: 'in_stock' as const,
  },
  {
    id: 'p6',
    name: 'Cetacin 125MG/60ML SYP',
    company: 'Vyali',
    category: 'Syrup',
    legacy_category: 'Paracetamol Syrup',
    pack: null,
    hsn: '3004',
    mrp: 40,
    stock_status: 'in_stock' as const,
  },
  {
    id: 'p7',
    name: 'Aldigesic-P TAB',
    company: 'Alkem',
    category: 'Tablet',
    legacy_category: 'Aceclo+para',
    pack: '80S',
    hsn: '3004',
    mrp: 90,
    stock_status: 'in_stock' as const,
  },
  {
    id: 'p8',
    name: 'Glenpar 650 TAB',
    company: 'Glenmark',
    category: 'Tablet',
    legacy_category: 'Paracetamol TAB',
    pack: '50S',
    hsn: '3004',
    mrp: 50,
    stock_status: 'out_of_stock' as const,
  },
];

describe('Step 2: Search normalization, synonyms, ranking & out-of-stock search visibility', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.BUYER_SESSION_SECRET = 'test-secret-key-at-least-32-chars-long';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.indrayanidistributors.com';
  });

  it('normalizes dosage units (500mg / 500 mg / 500) and form abbreviations (TAB/TABLET, SYP/SYRUP, INJ/INJECTION)', () => {
    expect(normalizeSearchText('Paracip 500MG TAB')).toBe('paracip 500 tablet');
    expect(normalizeSearchText('paracetamol 500 mg tablet')).toBe('paracetamol 500 tablet');
    expect(normalizeSearchText('paracetamol 500')).toBe('paracetamol 500');
    expect(normalizeSearchText('Cetacin 60 ML SYP')).toBe('cetacin 60ml syrup');
    expect(normalizeSearchText('Almox 500MG Caps')).toBe('almox 500 capsule');
    expect(normalizeSearchText('Paracan 2 ML INJ')).toBe('paracan 2ml injection');
    expect(trigramSimilarity('parcetamol', 'paracetamol')).toBeGreaterThan(0.5);
  });

  it('finds Paracetamol tablets for generic, brand synonyms, typos, prefixes, and dosage variants in proper rank order', () => {
    const indexed = SAMPLE_CATALOG.map((p) => indexProductForSearch(p));

    // 1. "paracetamol" finds primary paracetamol items first, in-stock before out-of-stock
    const paraRes = rankSearchProducts(indexed, 'paracetamol', NORMALIZED_SYNONYMS);
    expect(paraRes.length).toBeGreaterThanOrEqual(6);
    expect(paraRes.slice(0, 4).every((p) => p.stock_status !== 'out_of_stock')).toBe(true);
    expect(paraRes.some((p) => p.name === 'Calpol 500 TAB')).toBe(true); // out_of_stock included

    // 2. "paracetamol tablet" finds tablets only (excludes IV and syrup), in-stock before out-of-stock
    const paraTabRes = rankSearchProducts(indexed, 'paracetamol tablet', NORMALIZED_SYNONYMS);
    expect(paraTabRes.some((p) => p.name === 'Paraboost 650 TAB')).toBe(true);
    expect(paraTabRes.some((p) => p.name === 'Paracip 500MG TAB')).toBe(true);
    expect(paraTabRes.some((p) => p.name === 'Calpol 500 TAB')).toBe(true);
    expect(paraTabRes.some((p) => p.name === 'Neomol IV 100ML')).toBe(false);
    expect(paraTabRes.some((p) => p.name === 'Cetacin 125MG/60ML SYP')).toBe(false);

    // 3. "paracetamol 500" puts in-stock Paracip 500MG TAB before out-of-stock Calpol 500 TAB
    const para500Res = rankSearchProducts(indexed, 'paracetamol 500', NORMALIZED_SYNONYMS);
    expect(para500Res.map((p) => p.name)).toEqual(['Paracip 500MG TAB', 'Calpol 500 TAB']);

    // 4. "paracetamol 650mg tab" puts in-stock Paraboost 650 TAB before out-of-stock Glenpar 650 TAB
    const para650Res = rankSearchProducts(indexed, 'paracetamol 650mg tab', NORMALIZED_SYNONYMS);
    expect(para650Res.map((p) => p.name)).toEqual(['Paraboost 650 TAB', 'Glenpar 650 TAB']);

    // 5. "dolo" puts prefix name match (Dologesic Sp TAB) first, then synonym equivalents
    const doloRes = rankSearchProducts(indexed, 'dolo', NORMALIZED_SYNONYMS);
    expect(doloRes[0].name).toBe('Dologesic Sp TAB');
    expect(doloRes.some((p) => p.name === 'Paraboost 650 TAB')).toBe(true);

    // 6. "dolo 650" & "crocin" & "pcm" & typo "parcetamol" & prefix "parac"
    expect(rankSearchProducts(indexed, 'dolo 650', NORMALIZED_SYNONYMS).map((p) => p.name)).toEqual([
      'Paraboost 650 TAB',
      'Glenpar 650 TAB',
    ]);
    expect(rankSearchProducts(indexed, 'crocin', NORMALIZED_SYNONYMS).length).toBeGreaterThanOrEqual(5);
    expect(rankSearchProducts(indexed, 'pcm', NORMALIZED_SYNONYMS).length).toBeGreaterThanOrEqual(5);
    expect(rankSearchProducts(indexed, 'parcetamol', NORMALIZED_SYNONYMS).some((p) => p.name === 'Paraboost 650 TAB')).toBe(true);
    expect(rankSearchProducts(indexed, 'parac', NORMALIZED_SYNONYMS)[0].name).toBe('Paracip 500MG TAB');
  });

  it('includes out-of-stock items in search even when show_out_of_stock is false, while never exposing rates or legacy_category', async () => {
    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => true,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'https://www.indrayanidistributors.com',
      }),
    }));

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      show_mrp: false,
                      show_out_of_stock: false,
                      store_open: true,
                      require_phone_verification: true,
                      shop_name: 'Indrayani Distributor',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'search_synonyms') {
            return {
              select: () => ({
                eq: () => ({
                  limit: async () => ({
                    data: DEFAULT_SEARCH_SYNONYMS,
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: (cols: string) => {
                expect(cols).not.toMatch(/\brate\b|gst_percent/i);
                if (cols.includes('image_url')) {
                  return { in: async () => ({ data: [], error: null }) };
                }
                const chain = {
                  eq: () => chain,
                  neq: () => chain,
                  order: () => chain,
                  range: async () => ({ data: SAMPLE_CATALOG, count: SAMPLE_CATALOG.length, error: null }),
                };
                return chain;
              },
            };
          }
          return {};
        },
      }),
    }));

    const { GET: searchGET } = await import('@/app/api/products/search/route');
    const res = await searchGET(
      new Request('https://www.indrayanidistributors.com/api/products/search?q=paracetamol%20500')
    );
    expect(res.status).toBe(200);
    const bodyText = await res.text();
    const json = JSON.parse(bodyText);

    expect(json.products.map((p: { name: string }) => p.name)).toEqual([
      'Paracip 500MG TAB',
      'Calpol 500 TAB',
    ]);
    expect(bodyText).not.toContain('legacy_category');
    expect(bodyText).not.toContain('rate');
    expect(bodyText).not.toContain('gst_percent');
  });

  it('requires admin auth for /api/admin/search-synonyms', async () => {
    const buyerToken = createSignedBuyerToken({
      id: 'b0000000-0000-4000-8000-000000000001',
      name: 'Shree Medical',
      type: 'medical',
      area: 'Thane',
      city: 'Thane',
    });

    vi.doMock('next/headers', () => ({
      cookies: async () => ({
        get: (name: string) => (name === BUYER_SESSION_COOKIE ? { value: buyerToken } : undefined),
        getAll: () => [{ name: BUYER_SESSION_COOKIE, value: buyerToken }],
        set: () => {},
      }),
    }));

    const { GET: synGET, POST: synPOST } = await import('@/app/api/admin/search-synonyms/route');
    expect((await synGET()).status).toBe(401);
    expect(
      (
        await synPOST(
          new Request('https://www.indrayanidistributors.com/api/admin/search-synonyms', {
            method: 'POST',
            body: JSON.stringify({ term: 'paracetamol', alias: 'dolo' }),
          })
        )
      ).status
    ).toBe(401);
  });
});
