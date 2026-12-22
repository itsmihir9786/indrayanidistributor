import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  rankAndFilterBuyerSuggestions,
  toPublicBuyerSuggestion,
} from '../search';
import {
  createSignedBuyerToken,
  verifySignedBuyerToken,
} from '@/lib/auth/buyer-session';

const SAMPLE_BUYERS = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Shree Medical & General Stores',
    type: 'medical',
    area: 'Kalyan West',
    city: 'Kalyan',
    phone: '+919822012345',
    whatsapp: '+919822012345',
    address: 'Shop 4, Station Road',
    gstin: '27AAAAA0000A1Z5',
    drug_licence_no: '20B-1234',
    grade: 'D',
    grade_notes: 'Internal watchlist',
    active: true,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Apex Care Hospital',
    type: 'hospital',
    area: 'Dombivli East',
    city: 'Dombivli',
    phone: '+919000000011',
    whatsapp: '+919000000011',
    address: 'Dombivli Station',
    grade: 'A',
    grade_notes: 'VIP',
    active: true,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Dr. Kavita Vaseem Rao',
    type: 'clinic',
    area: 'Kalyan East',
    city: 'Kalyan',
    phone: '+919000000022',
    grade: 'F',
    grade_notes: 'Blocked',
    active: true,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'Inactive Medical Store',
    type: 'medical',
    area: 'Thane',
    city: 'Thane',
    phone: '+919000000000',
    grade: 'B',
    active: false,
  },
];

describe('Stage 3 buyer name matching', () => {
  it('matches partial multi-word query "shree med" to "Shree Medical & General Stores"', () => {
    const res = rankAndFilterBuyerSuggestions(SAMPLE_BUYERS, 'shree med');
    expect(res.length).toBeGreaterThan(0);
    expect(res[0].name).toBe('Shree Medical & General Stores');
  });

  it('tolerates minor typos like "apx hosp" and "kavita waseem"', () => {
    const res1 = rankAndFilterBuyerSuggestions(SAMPLE_BUYERS, 'apx hosp');
    expect(res1[0]?.name).toBe('Apex Care Hospital');

    const res2 = rankAndFilterBuyerSuggestions(SAMPLE_BUYERS, 'kavita waseem');
    expect(res2[0]?.name).toBe('Dr. Kavita Vaseem Rao');
  });

  it('enforces minimum 2 characters, excludes inactive buyers, and caps at 8 results', () => {
    expect(rankAndFilterBuyerSuggestions(SAMPLE_BUYERS, 's')).toEqual([]);
    expect(rankAndFilterBuyerSuggestions(SAMPLE_BUYERS, 'inactive')).toEqual([]);

    const many = Array.from({ length: 15 }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      name: `Shree Pharma ${i + 1}`,
      type: 'medical',
      area: 'Kalyan',
      city: 'Kalyan',
      active: true,
    }));
    expect(rankAndFilterBuyerSuggestions(many, 'shree')).toHaveLength(8);
  });
});

describe('Signed httpOnly buyer session cookie', () => {
  it('signs and verifies a 12-hour session token and rejects tampering or expiry', () => {
    const now = 1_700_000_000_000;
    const token = createSignedBuyerToken(
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'Shree Medical & General Stores',
        type: 'medical',
        area: 'Kalyan West',
        city: 'Kalyan',
      },
      now
    );

    const verified = verifySignedBuyerToken(token, now + 60_000);
    expect(verified).not.toBeNull();
    expect(verified?.buyerId).toBe('11111111-1111-4111-8111-111111111111');
    expect(verified?.name).toBe('Shree Medical & General Stores');

    // Tampered token
    const tampered = `${token.slice(0, -3)}xxx`;
    expect(verifySignedBuyerToken(tampered, now + 60_000)).toBeNull();

    // Expired after 12h + 1s
    expect(verifySignedBuyerToken(token, now + 12 * 60 * 60 * 1000 + 1000)).toBeNull();
  });
});

describe('No grade or sensitive PII leak check', () => {
  it('strips grade, grade_notes, phone, address, gstin, dlno from public buyer suggestions and tokens', () => {
    const leaky = SAMPLE_BUYERS[0];
    const sanitized = toPublicBuyerSuggestion(leaky);
    const json = JSON.stringify(sanitized);

    expect(Object.keys(sanitized).sort()).toEqual(['area', 'city', 'id', 'name', 'type']);
    expect(json).not.toContain('grade');
    expect(json).not.toContain('Internal watchlist');
    expect(json).not.toContain('9822012345');
    expect(json).not.toContain('Station Road');
    expect(json).not.toContain('27AAAAA0000A1Z5');
    expect(json).not.toContain('20B-1234');

    const token = createSignedBuyerToken(leaky as never);
    const decodedPayload = Buffer.from(token.split('.')[0], 'base64url').toString('utf8');
    expect(decodedPayload).not.toContain('grade');
    expect(decodedPayload).not.toContain('Internal watchlist');
    expect(decodedPayload).not.toContain('9822012345');
    expect(decodedPayload).not.toContain('Station Road');
  });

  beforeEach(() => {
    vi.resetModules();
  });

  it('HTTP /api/buyers/search and /api/buyers/verify never leak grade or phone in response JSON', async () => {
    const mockFrom = vi.fn((table: string) => {
      if (table === 'app_settings') {
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({
                data: {
                  show_rates: true,
                  require_phone_verification: true,
                  shop_name: 'Indrayani Distributor',
                },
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
                  ...SAMPLE_BUYERS[0],
                },
                error: null,
              }),
            }),
          }),
        };
      }
      if (table === 'verification_attempts') {
        return {
          select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
          delete: () => ({ eq: async () => ({ error: null }) }),
        };
      }
      return {};
    });

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        rpc: async () => ({
          data: [SAMPLE_BUYERS[0]],
          error: null,
        }),
        from: mockFrom,
      }),
    }));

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

    const { GET: searchGET } = await import('@/app/api/buyers/search/route');
    const searchRes = await searchGET(new Request('http://localhost/api/buyers/search?q=shree'));
    const searchText = await searchRes.text();
    expect(searchRes.status).toBe(200);
    expect(searchText).toContain('Shree Medical & General Stores');
    expect(searchText).not.toContain('"grade"');
    expect(searchText).not.toContain('grade_notes');
    expect(searchText).not.toContain('9822012345');
    expect(searchText).not.toContain('Station Road');

    const { POST: verifyPOST } = await import('@/app/api/buyers/verify/route');
    const verifyRes = await verifyPOST(
      new Request('http://localhost/api/buyers/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerId: SAMPLE_BUYERS[0].id,
          last4: '2345',
        }),
      })
    );
    const verifyText = await verifyRes.text();
    expect(verifyRes.status).toBe(200);
    expect(verifyText).toContain('Shree Medical & General Stores');
    expect(verifyText).not.toContain('"grade"');
    expect(verifyText).not.toContain('grade_notes');
    expect(verifyText).not.toContain('9822012345');
  });

  it('returns noPhoneOnFile=true (422) for buyers missing phone and logs callback request without leaking grade', async () => {
    const noPhoneBuyer = {
      id: '55555555-5555-4555-8555-555555555555',
      name: 'No Phone Pharmacy',
      type: 'medical',
      area: 'Thane',
      city: 'Thane',
      phone: null,
      whatsapp: null,
      grade: 'B',
      active: true,
    };

    const callbackInserts: unknown[] = [];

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

    vi.doMock('@/lib/notify', () => ({
      notifyAdminCallbackRequest: vi.fn(async () => {}),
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
                  maybeSingle: async () => ({ data: noPhoneBuyer, error: null }),
                }),
              }),
            };
          }
          if (table === 'verification_attempts') {
            return {
              select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }),
            };
          }
          if (table === 'callback_requests') {
            return {
              insert: async (row: unknown) => {
                callbackInserts.push(row);
                return { error: null };
              },
            };
          }
          return {};
        },
      }),
    }));

    const { POST: verifyPOST } = await import('@/app/api/buyers/verify/route');
    const verifyRes = await verifyPOST(
      new Request('http://localhost/api/buyers/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ buyerId: noPhoneBuyer.id }),
      })
    );
    const verifyJson = await verifyRes.json();
    expect(verifyRes.status).toBe(422);
    expect(verifyJson.noPhoneOnFile).toBe(true);
    expect(JSON.stringify(verifyJson)).not.toContain('"grade"');

    const { POST: cbPOST } = await import('@/app/api/buyers/callback-request/route');
    const cbRes = await cbPOST(
      new Request('http://localhost/api/buyers/callback-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerId: noPhoneBuyer.id,
          phone: '9822011111',
          notes: 'Call after 2pm',
        }),
      })
    );
    const cbText = await cbRes.text();
    const cbJson = JSON.parse(cbText);
    expect(cbRes.status).toBe(201);
    expect(cbJson.success).toBe(true);
    expect(cbJson.referenceCode).toMatch(/^CB-[A-F0-9]{6}$/);
    expect(cbText).not.toContain('"grade"');
    expect(callbackInserts).toHaveLength(1);
  });

  it('never returns rate or gst_percent to public search and hides MRP when show_mrp is false', async () => {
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
    }));

    const selectedColumns: string[] = [];
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { show_mrp: false, show_out_of_stock: true, require_phone_verification: true, shop_name: 'Indrayani Distributor' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: (cols: string) => {
                selectedColumns.push(cols);
                if (cols.includes('image_url')) {
                  return {
                    in: async () => ({ data: [], error: null }),
                  };
                }
                const row = {
                  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
                  name: 'Dolo 650',
                  company: 'Micro Labs',
                  category: 'Tablet',
                  pack: '15S',
                  hsn: '3004',
                  stock_status: 'in_stock',
                };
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

    const { searchProductsPublic } = await import('@/lib/products/search');

    const result = await searchProductsPublic({ query: 'dolo' });
    expect(result.showMrp).toBe(false);
    expect(result.products[0].mrp).toBeNull();
    expect(JSON.stringify(result)).not.toContain('"rate"');
    expect(JSON.stringify(result)).not.toContain('gst_percent');
    expect(selectedColumns.every((c) => !/\brate\b|gst_percent/i.test(c))).toBe(true);
  });
});
