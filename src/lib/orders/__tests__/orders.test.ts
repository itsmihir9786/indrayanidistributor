import { describe, it, expect, vi, beforeEach } from 'vitest';
import { evaluateGradeRule } from '../grade-rules';

describe('Internal buyer grade rules', () => {
  it('allows ungraded buyers as new', () => {
    const res = evaluateGradeRule(null, null, 25000);
    expect(res.allowed).toBe(true);
    expect(res.blocked).toBe(false);
    expect(res.status).toBe('new');
  });

  it('allows Grade A with unlimited max_order_value', () => {
    const res = evaluateGradeRule(
      'A',
      { max_order_value: null, requires_approval: false, blocked: false },
      500000
    );
    expect(res.allowed).toBe(true);
    expect(res.status).toBe('new');
  });

  it('marks Grade C as pending_approval when exceeding max_order_value, and never leaks grade', () => {
    const under = evaluateGradeRule(
      'C',
      { max_order_value: 50000, requires_approval: false, blocked: false },
      45000
    );
    expect(under.status).toBe('new');

    const over = evaluateGradeRule(
      'C',
      { max_order_value: 50000, requires_approval: false, blocked: false },
      50001
    );
    expect(over.allowed).toBe(true);
    expect(over.status).toBe('pending_approval');
    expect(over.buyerMessage.toLowerCase()).not.toContain('grade');
  });

  it('marks Grade D with requires_approval=true as pending_approval regardless of amount', () => {
    const res = evaluateGradeRule(
      'D',
      { max_order_value: 25000, requires_approval: true, blocked: false },
      500
    );
    expect(res.allowed).toBe(true);
    expect(res.status).toBe('pending_approval');
  });

  it('blocks Grade F buyers with exact distributor contact message and no grade leak', () => {
    const res = evaluateGradeRule(
      'F',
      { max_order_value: 0, requires_approval: true, blocked: true },
      100
    );
    expect(res.allowed).toBe(false);
    expect(res.blocked).toBe(true);
    expect(res.status).toBeNull();
    expect(res.buyerMessage).toBe('Please contact the distributor to place an order.');
  });
});

describe('Server-side order creation, price recomputation, and no grade leak', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('recomputes prices from DB, sets pending_approval on grade limit, and never returns grade', async () => {
    const buyerId = '11111111-1111-4111-8111-111111111111';
    const prodId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    let insertedOrderPayload: Record<string, unknown> | null = null;

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => true,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      }),
      getServerEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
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
                    data: { show_rates: true, require_phone_verification: true, shop_name: 'Indrayani Distributor' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'buyers') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: buyerId,
                      name: 'Shree Medical & General Stores',
                      grade: 'C',
                      phone: '+919822012345',
                      whatsapp: '+919822012345',
                      email: null,
                      address: 'Kalyan',
                      city: 'Kalyan',
                      active: true,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: () => ({
                in: async () => ({
                  data: [
                    {
                      id: prodId,
                      name: 'Merotas 1GM INJ',
                      pack: 'INJ',
                      rate: 250,
                      gst_percent: 5,
                      active: true,
                      stock_status: 'in_stock',
                    },
                  ],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'grade_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      grade: 'C',
                      max_order_value: 1000,
                      requires_approval: false,
                      blocked: false,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'orders') {
            return {
              insert: (payload: Record<string, unknown>) => {
                insertedOrderPayload = payload;
                return {
                  select: () => ({
                    single: async () => ({
                      data: {
                        id: 'IND-0001',
                        ...payload,
                        created_at: '2026-12-02T12:00:00Z',
                        updated_at: '2026-12-02T12:00:00Z',
                      },
                      error: null,
                    }),
                  }),
                };
              },
            };
          }
          if (table === 'order_items') {
            return {
              insert: (rows: Record<string, unknown>[]) => ({
                select: async () => ({
                  data: rows.map((r, i) => ({ id: `item-${i}`, ...r })),
                  error: null,
                }),
              }),
            };
          }
          return {};
        },
      }),
    }));

    const { placeOrderForBuyer } = await import('../create-order');
    const outcome = await placeOrderForBuyer({
      buyerId,
      items: [{ productId: prodId, qty: 5 }], // 5 * 250 = 1250 > 1000 limit
      notes: 'Urgent',
    });

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(insertedOrderPayload).toMatchObject({
        buyer_id: buyerId,
        status: 'pending_approval',
        subtotal_estimate: 1250,
        gst_estimate: 62.5,
        total_estimate: 1312.5,
      });
      expect(outcome.order.id).toBe('IND-0001');
      expect('subtotal_estimate' in outcome.order).toBe(false);
      expect('gst_estimate' in outcome.order).toBe(false);
      expect('total_estimate' in outcome.order).toBe(false);
      expect('rate_snapshot' in outcome.order.items[0]).toBe(false);
      expect('gst_percent_snapshot' in outcome.order.items[0]).toBe(false);
      expect(outcome.requiresApproval).toBe(true);
      expect(JSON.stringify(outcome)).not.toContain('"grade"');
      expect(JSON.stringify(outcome)).not.toContain('rate_snapshot');
      expect(JSON.stringify(outcome)).not.toContain('total_estimate');
    }
  });

  it('rejects out_of_stock items with item-level 409 OUT_OF_STOCK', async () => {
    const buyerId = '11111111-1111-4111-8111-111111111111';
    const oosProdId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => true,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      }),
      getServerEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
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
                    data: { show_rates: true, require_phone_verification: true, shop_name: 'Indrayani Distributor' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'buyers') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { id: buyerId, name: 'Test Chemist', grade: 'A', active: true },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: () => ({
                in: async () => ({
                  data: [
                    {
                      id: oosProdId,
                      name: 'Dolo 650',
                      pack: '15S',
                      mrp: 35,
                      rate: 25,
                      gst_percent: 12,
                      active: true,
                      stock_status: 'out_of_stock',
                    },
                  ],
                  error: null,
                }),
              }),
            };
          }
          return {};
        },
      }),
    }));

    const { placeOrderForBuyer } = await import('../create-order');
    const outcome = await placeOrderForBuyer({
      buyerId,
      items: [{ productId: oosProdId, qty: 2 }],
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.statusCode).toBe(409);
      expect(outcome.code).toBe('OUT_OF_STOCK');
      expect(outcome.outOfStockItems).toEqual([{ productId: oosProdId, name: 'Dolo 650' }]);
    }
  });

  it('guards against rate > mrp with item-level 409 RATE_EXCEEDS_MRP', async () => {
    const buyerId = '11111111-1111-4111-8111-111111111111';
    const badProdId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    vi.spyOn(console, 'warn').mockImplementation(() => {});

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => true,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      }),
      getServerEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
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
                    data: { show_rates: true, require_phone_verification: true, shop_name: 'Indrayani Distributor' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'buyers') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { id: buyerId, name: 'Test Chemist', grade: 'A', active: true },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: () => ({
                in: async () => ({
                  data: [
                    {
                      id: badProdId,
                      name: 'Olmezest 20MG TAB',
                      pack: '10S',
                      mrp: 136.88,
                      rate: 197.75,
                      gst_percent: 12,
                      active: true,
                      stock_status: 'in_stock',
                    },
                  ],
                  error: null,
                }),
              }),
            };
          }
          return {};
        },
      }),
    }));

    const { placeOrderForBuyer } = await import('../create-order');
    const outcome = await placeOrderForBuyer({
      buyerId,
      items: [{ productId: badProdId, qty: 1 }],
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.statusCode).toBe(409);
      expect(outcome.code).toBe('RATE_EXCEEDS_MRP');
      expect(outcome.rateViolationItems).toEqual([
        { productId: badProdId, name: 'Olmezest 20MG TAB', rate: 197.75, mrp: 136.88 },
      ]);
    }
  });

  it('blocks Grade F buyer, logs inquiry, and returns distributor contact message', async () => {
    const buyerId = '22222222-2222-4222-8222-222222222222';
    const prodId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const loggedAlerts: unknown[] = [];

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => true,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
      }),
      getServerEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service',
        NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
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
                    data: { show_rates: false, require_phone_verification: true, shop_name: 'Indrayani Distributor' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'buyers') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: buyerId,
                      name: 'Blocked Medical',
                      grade: 'F',
                      phone: '+919822099999',
                      whatsapp: null,
                      email: null,
                      address: null,
                      city: 'Thane',
                      active: true,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: () => ({
                in: async () => ({
                  data: [{ id: prodId, name: 'Test Med', pack: '10S', rate: 100, gst_percent: 5, active: true }],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'grade_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { grade: 'F', max_order_value: 0, requires_approval: true, blocked: true },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'notification_logs') {
            return {
              insert: async (row: unknown) => {
                loggedAlerts.push(row);
                return { error: null };
              },
            };
          }
          return {};
        },
      }),
    }));

    const { placeOrderForBuyer } = await import('../create-order');
    const outcome = await placeOrderForBuyer({
      buyerId,
      items: [{ productId: prodId, qty: 1 }],
    });

    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.blocked).toBe(true);
      expect(outcome.statusCode).toBe(403);
      expect(outcome.message).toBe('Please contact the distributor to place an order.');
    }
    expect(loggedAlerts).toHaveLength(1);
  });
});
