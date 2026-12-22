import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getMissingBusinessDetails,
  isValidGstin,
  isValidIndianMobile,
  maskEmailAddress,
  maskPhoneNumber,
  validateSettingsFields,
} from '@/lib/settings/validation';

const ORIGINAL_ENV = { ...process.env };

describe('Settings masking, validation, and WhatsApp notification security', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  it('masks admin emails and phone numbers cleanly', () => {
    expect(maskEmailAddress('alice@gmail.com')).toBe('a***@gmail.com');
    expect(maskEmailAddress('  OrdersDesk@company.co.in  ')).toBe('O***@company.co.in');
    expect(maskEmailAddress('x@domain.org')).toBe('x***@domain.org');
    expect(maskEmailAddress('')).toBeNull();
    expect(maskEmailAddress('not-an-email')).toBeNull();
    expect(maskEmailAddress(null)).toBeNull();

    expect(maskPhoneNumber('919822006895')).toBe('+91*****6895');
    expect(maskPhoneNumber('+91 98220-06895')).toBe('+91*****6895');
    expect(maskPhoneNumber('9822006895')).toBe('+91*****6895');
    expect(maskPhoneNumber('')).toBeNull();
    expect(maskPhoneNumber(null)).toBeNull();
  });

  it('validates GSTIN, 10-digit Indian mobile numbers, non-empty licence, and missing details', () => {
    expect(isValidGstin('27AABCU9603R1ZM')).toBe(true);
    expect(isValidGstin('BADGSTIN')).toBe(false);
    expect(isValidIndianMobile('+91 98220-12345')).toBe(true);
    expect(isValidIndianMobile('5123456789')).toBe(false);

    const errs = validateSettingsFields({
      shop_name: 'Indrayani Distributor',
      shop_dlno: '  ',
      shop_gstin: 'INVALID',
      shop_phone: '12345',
      shop_whatsapp: '9822012345',
      admin_whatsapp: '123',
      admin_email: 'bad-email',
    });
    expect(errs.shop_dlno).toBeTruthy();
    expect(errs.shop_gstin).toBeTruthy();
    expect(errs.shop_phone).toBeTruthy();
    expect(errs.shop_whatsapp).toBeUndefined();
    expect(errs.admin_whatsapp).toBeTruthy();
    expect(errs.admin_email).toBeTruthy();

    expect(
      getMissingBusinessDetails({
        shop_dlno: 'MH-20B-100',
        shop_gstin: '27AABCU9603R1ZM',
        shop_phone: '9822012345',
        shop_whatsapp: '9822012345',
        shop_address: 'Shop 1, Kalyan',
        dispatch_cutoff: '4:00 PM',
        delivery_areas: 'Thane',
        return_policy_text: 'Intact packs within 7 days.',
      })
    ).toEqual([]);
  });

  it('requires admin auth and reports SMTP removal on POST /api/admin/notifications/test-email', async () => {
    let authed: { id: string } | null = null;
    vi.doMock('@/lib/supabase/server', () => ({
      getAuthenticatedAdmin: async () => authed,
    }));

    const { POST } = await import('@/app/api/admin/notifications/test-email/route');
    const unauthRes = await POST();
    expect(unauthRes.status).toBe(401);

    authed = { id: 'admin-1' };
    const authRes = await POST();
    expect(authRes.status).toBe(410);
  });

  it('builds owner wa.me link for +91 9372035310 in live mode without requiring DEMO_MODE', async () => {
    delete process.env.DEMO_MODE;
    delete process.env.ADMIN_WHATSAPP_NUMBER;

    vi.doMock('@/lib/supabase/server', () => ({
      getAuthenticatedAdmin: async () => ({ id: 'admin-1', email: 'admin@example.com' }),
    }));
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { admin_whatsapp: null }, error: null }),
            }),
          }),
        }),
      }),
    }));

    const { GET } = await import('@/app/api/admin/notifications/whatsapp-link/route');
    const res = await GET(new Request('http://localhost/api/admin/notifications/whatsapp-link?test=1'));
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toMatch(/^https:\/\/wa\.me\/919372035310\?text=/);
  });

  it('never exposes WhatsApp tokens or env secrets in any settings API response', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'super-secret-service-role-token';
    process.env.WHATSAPP_TOKEN = 'meta-permanent-secret-token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '999888777666';
    process.env.OWNER_WHATSAPP_NUMBER = '919988776655';

    let currentAdmin: { id: string; email: string } | null = null;

    vi.doMock('@/lib/supabase/server', () => ({
      getAuthenticatedAdmin: async () => currentAdmin,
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
                      id: 'default',
                      show_rates: true,
                      require_phone_verification: true,
                      admin_email: null,
                      admin_whatsapp: null,
                      shop_name: 'Indrayani Distributor',
                      shop_phone: '9822012345',
                      shop_whatsapp: '9822012345',
                      shop_address: 'Kalyan West',
                      shop_gstin: '27AABCU9603R1ZM',
                      shop_dlno: 'MH-20B-1234',
                      dispatch_cutoff: '4 PM',
                      delivery_areas: 'Kalyan',
                      return_policy_text: 'Standard norms',
                      updated_at: new Date().toISOString(),
                    },
                    error: null,
                  }),
                }),
              }),
              upsert: async () => ({ error: null }),
            };
          }
          if (table === 'grade_settings') {
            return {
              select: () => ({
                order: async () => ({ data: [], error: null }),
              }),
              upsert: async () => ({ error: null }),
            };
          }
          if (table === 'products') {
            const countResult = { count: 10, error: null };
            const countQuery = {
              eq: () => countQuery,
              not: () => countQuery,
              neq: () => countQuery,
              or: async () => countResult,
              then: (resolve: (v: typeof countResult) => void) => resolve(countResult),
            };
            return { select: () => countQuery };
          }
          if (table === 'notification_logs') {
            return {
              select: () => ({
                order: () => ({
                  limit: async () => ({
                    data: [
                      {
                        id: 'log-1',
                        order_id: 'IND-0001',
                        channel: 'whatsapp',
                        status: 'sent',
                        attempts: 1,
                        created_at: new Date().toISOString(),
                      },
                    ],
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {};
        },
      }),
    }));

    const settingsRoute = await import('@/app/api/admin/settings/route');

    const unauthGet = await settingsRoute.GET();
    expect(unauthGet.status).toBe(401);

    currentAdmin = { id: 'admin-1', email: 'owner@example.com' };
    const authGet = await settingsRoute.GET();
    expect(authGet.status).toBe(200);
    const authText = await authGet.text();
    const authJson = JSON.parse(authText);

    expect(authJson.overview).toMatchObject({
      whatsappConfigured: true,
      maskedOwnerWhatsapp: '+91*****6655',
    });
    expect(authJson.demoStatus).toBeUndefined();

    for (const secret of [
      'super-secret-service-role-token',
      'meta-permanent-secret-token',
      '999888777666',
      '919988776655',
    ]) {
      expect(authText).not.toContain(secret);
    }

    const authPatch = await settingsRoute.PATCH(
      new Request('http://localhost/api/admin/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          appSettings: {
            show_rates: true,
            require_phone_verification: true,
            shop_name: 'Indrayani Distributor',
            shop_dlno: 'MH-20B-1234',
            shop_gstin: '27AABCU9603R1ZM',
            shop_phone: '9822012345',
          },
        }),
      })
    );
    expect(authPatch.status).toBe(200);
    const patchText = await authPatch.text();
    for (const secret of ['meta-permanent-secret-token', '919988776655']) {
      expect(patchText).not.toContain(secret);
    }
  });

  it('masks OWNER_WHATSAPP_NUMBER in /api/admin/settings and returns no demoStatus even if DEMO_MODE env is set', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'super-secret-service-role-token';
    process.env.DEMO_MODE = 'true';
    process.env.DEMO_ALERT_WHATSAPP = '919822006895';
    process.env.OWNER_WHATSAPP_NUMBER = '919822006895';

    vi.doMock('@/lib/supabase/server', () => ({
      getAuthenticatedAdmin: async () => ({ id: 'admin-1', email: 'admin@example.com' }),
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
                      id: 'default',
                      show_mrp: false,
                      show_out_of_stock: true,
                      store_open: true,
                      send_buyer_confirmations: false,
                      require_phone_verification: true,
                      shop_name: 'Indrayani Distributor',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'grade_settings') {
            return { select: () => ({ order: async () => ({ data: [], error: null }) }) };
          }
          if (table === 'products') {
            const countResult = { count: 0, error: null };
            const countQuery = {
              eq: () => countQuery,
              not: () => countQuery,
              neq: () => countQuery,
              or: async () => countResult,
              then: (resolve: (v: typeof countResult) => void) => resolve(countResult),
            };
            return { select: () => countQuery };
          }
          if (table === 'notification_logs') {
            return {
              select: () => ({ order: () => ({ limit: async () => ({ data: [], error: null }) }) }),
            };
          }
          return {};
        },
      }),
    }));

    const settingsRoute = await import('@/app/api/admin/settings/route');
    const res = await settingsRoute.GET();
    expect(res.status).toBe(200);
    const text = await res.text();
    const json = JSON.parse(text);

    expect(json.demoStatus).toBeUndefined();
    expect(json.overview).toMatchObject({
      ownerWhatsappSet: true,
      maskedOwnerWhatsapp: '+91*****6895',
    });
    expect(text).not.toContain('919822006895');
  });
});
