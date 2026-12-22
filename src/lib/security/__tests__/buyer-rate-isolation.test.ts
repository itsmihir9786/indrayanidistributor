import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignedBuyerToken, BUYER_SESSION_COOKIE } from '@/lib/auth/buyer-session';

const RATE_FIELDS_PATTERN =
  /"(?:rate|gst_percent|rate_snapshot|gst_percent_snapshot|subtotal_estimate|gst_estimate|total_estimate)"/;

describe('Stage 2: Buyer & public rate/total isolation', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.BUYER_SESSION_SECRET = 'test-secret-key-at-least-32-chars-long';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.indrayanidistributors.com';
  });

  it('public /api/products/search and /api/products/rates never select or return rate, gst_percent, or rupee amounts', async () => {
    const selectedQueries: string[] = [];

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => true,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'https://www.indrayanidistributors.com',
      }),
      getServerEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
        NEXT_PUBLIC_SITE_URL: 'https://www.indrayanidistributors.com',
      }),
      isDemoMode: () => false,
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
                      show_out_of_stock: true,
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
          if (table === 'products') {
            return {
              select: (cols: string) => {
                selectedQueries.push(cols);
                const row = {
                  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                  name: 'DOLO 650 TAB',
                  company: 'MICRO LABS',
                  category: 'Tablet',
                  pack: '15S',
                  hsn: '3004',
                  stock_status: 'in_stock',
                };
                if (cols.includes('image_url')) {
                  return { in: async () => ({ data: [row], error: null }) };
                }
                if (cols === 'id, stock_status' || cols === 'id, mrp, stock_status') {
                  return {
                    eq: () => ({
                      in: async () => ({ data: [row], error: null }),
                    }),
                  };
                }
                const chain = {
                  eq: () => chain,
                  neq: () => chain,
                  ilike: () => chain,
                  or: () => chain,
                  order: () => chain,
                  range: async () => ({ data: [row], count: 1, error: null }),
                };
                return chain;
              },
            };
          }
          return {};
        },
      }),
    }));

    const token = createSignedBuyerToken({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'SHREE MEDICAL',
      type: 'medical',
      area: 'Shivajinagar',
      city: 'Pune',
    });

    vi.doMock('next/headers', () => ({
      cookies: async () => ({
        get: (name: string) => (name === BUYER_SESSION_COOKIE ? { value: token } : undefined),
      }),
    }));

    const { GET: searchGET } = await import('@/app/api/products/search/route');
    const searchRes = await searchGET(
      new Request('https://www.indrayanidistributors.com/api/products/search?q=dolo')
    );
    const searchText = await searchRes.text();
    expect(searchRes.status).toBe(200);
    expect(searchText).not.toMatch(RATE_FIELDS_PATTERN);
    expect(searchText).not.toContain('₹');

    const { POST: ratesPOST } = await import('@/app/api/products/rates/route');
    const ratesRes = await ratesPOST(
      new Request('https://www.indrayanidistributors.com/api/products/rates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productIds: ['aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'] }),
      })
    );
    const ratesText = await ratesRes.text();
    expect(ratesRes.status).toBe(200);
    expect(ratesText).not.toMatch(RATE_FIELDS_PATTERN);
    expect(ratesText).not.toContain('₹');

    expect(selectedQueries.length).toBeGreaterThan(0);
    expect(selectedQueries.every((c) => !/\brate\b|gst_percent/i.test(c))).toBe(true);
  });

  it('buyer /api/orders and /api/orders/[id] never return rate_snapshot, gst, totals, or rupee amounts', async () => {
    const orderSelects: string[] = [];

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => true,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'https://www.indrayanidistributors.com',
      }),
      getServerEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
        NEXT_PUBLIC_SITE_URL: 'https://www.indrayanidistributors.com',
      }),
      isDemoMode: () => false,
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
                      show_out_of_stock: true,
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
          if (table === 'orders') {
            const sampleOrder = {
              id: 'IND-0010',
              status: 'new',
              payment_mode: 'direct',
              notes: null,
              created_at: '2026-12-22T10:00:00.000Z',
              updated_at: '2026-12-22T10:00:00.000Z',
              order_items: [
                {
                  id: 'item-1',
                  product_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                  product_name_snapshot: 'DOLO 650 TAB',
                  pack_snapshot: '15S',
                  qty: 4,
                },
              ],
            };
            return {
              select: (cols: string) => {
                orderSelects.push(cols);
                return {
                  eq: () => ({
                    eq: () => ({
                      maybeSingle: async () => ({ data: sampleOrder, error: null }),
                    }),
                    order: () => ({
                      limit: async () => ({ data: [sampleOrder], error: null }),
                    }),
                  }),
                };
              },
            };
          }
          return {};
        },
      }),
    }));

    const token = createSignedBuyerToken({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'SHREE MEDICAL',
      type: 'medical',
      area: 'Shivajinagar',
      city: 'Pune',
    });

    vi.doMock('next/headers', () => ({
      cookies: async () => ({
        get: (name: string) => (name === BUYER_SESSION_COOKIE ? { value: token } : undefined),
      }),
    }));

    const { GET: listOrdersGET } = await import('@/app/api/orders/route');
    const listRes = await listOrdersGET();
    const listText = await listRes.text();
    expect(listRes.status).toBe(200);
    expect(listText).not.toMatch(RATE_FIELDS_PATTERN);
    expect(listText).not.toContain('₹');

    const { GET: detailOrderGET } = await import('@/app/api/orders/[id]/route');
    const detailRes = await detailOrderGET(
      new Request('https://www.indrayanidistributors.com/api/orders/IND-0010'),
      { params: Promise.resolve({ id: 'IND-0010' }) }
    );
    const detailText = await detailRes.text();
    expect(detailRes.status).toBe(200);
    expect(detailText).not.toMatch(RATE_FIELDS_PATTERN);
    expect(detailText).not.toContain('₹');
    expect(detailText).not.toMatch(/Rs\.?\s*\d+/i);

    expect(orderSelects.length).toBeGreaterThanOrEqual(2);
    expect(
      orderSelects.every(
        (cols) => !/rate_snapshot|gst_percent_snapshot|total_estimate|subtotal_estimate|gst_estimate/i.test(cols)
      )
    ).toBe(true);
  });
});
