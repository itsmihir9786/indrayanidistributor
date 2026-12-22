import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignedAdminToken, ADMIN_SESSION_COOKIE } from '@/lib/auth/admin-session';
import { BUYER_SESSION_COOKIE, createSignedBuyerToken } from '@/lib/auth/buyer-session';

const ORIGINAL_ENV = { ...process.env };

describe('Stage 4: Admin settings & order export authorization', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env = { ...ORIGINAL_ENV };
    process.env.BUYER_SESSION_SECRET = 'test-session-secret-min-32-chars-ok';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.indrayanidistributors.com';
    process.env.BUYER_SHARED_PASSWORD = 'BuyerPassword!99';
    process.env.ADMIN_LOGIN_PASSWORD = 'StrongAdminPassword123!';
    process.env.OWNER_WHATSAPP_NUMBER = '919820001234';
    process.env.WHATSAPP_TOKEN = 'wa-token-secret-xyz';
    process.env.WHATSAPP_PHONE_NUMBER_ID = '1020304050';
  });

  it('requires admin auth for GET/PATCH /api/admin/settings and /api/admin/orders/export', async () => {
    const buyerToken = createSignedBuyerToken({
      id: 'b0000000-0000-4000-8000-000000000001',
      name: 'Shree Medical',
      type: 'medical',
      area: 'Thane',
      city: 'Thane',
    });

    let cookieMap: Record<string, string> = { [BUYER_SESSION_COOKIE]: buyerToken };

    vi.doMock('next/headers', () => ({
      cookies: async () => ({
        get: (name: string) => (cookieMap[name] ? { value: cookieMap[name] } : undefined),
        getAll: () => Object.entries(cookieMap).map(([name, value]) => ({ name, value })),
        set: () => {},
      }),
    }));

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => false,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'https://www.indrayanidistributors.com',
      }),
    }));

    const { GET: settingsGET, PATCH: settingsPATCH } = await import(
      '@/app/api/admin/settings/route'
    );
    const { GET: exportGET } = await import('@/app/api/admin/orders/export/route');

    // Buyer cookie rejected with 401
    expect((await settingsGET()).status).toBe(401);
    expect(
      (
        await settingsPATCH(
          new Request('https://www.indrayanidistributors.com/api/admin/settings', {
            method: 'PATCH',
            body: JSON.stringify({}),
          })
        )
      ).status
    ).toBe(401);
    expect((await exportGET()).status).toBe(401);

    // Admin cookie accepted, returns booleans and masked owner number (never raw secrets)
    cookieMap = { [ADMIN_SESSION_COOKIE]: createSignedAdminToken() };
    const adminSettingsRes = await settingsGET();
    expect(adminSettingsRes.status).toBe(200);
    const text = await adminSettingsRes.text();
    const json = JSON.parse(text);

    expect(json.overview.whatsappConfigured).toBe(true);
    expect(json.overview.buyerPasswordSet).toBe(true);
    expect(json.overview.adminPasswordSet).toBe(true);
    expect(json.overview.maskedOwnerWhatsapp).toBe('+91*****1234');
    expect(json.demoStatus).toBeUndefined();

    // Never leaks raw secrets or raw owner phone
    expect(text).not.toContain('BuyerPassword!99');
    expect(text).not.toContain('StrongAdminPassword123!');
    expect(text).not.toContain('wa-token-secret-xyz');
    expect(text).not.toContain('919820001234');

    const exportRes = await exportGET();
    expect(exportRes.status).toBe(200);
    expect(exportRes.headers.get('content-type')).toContain('text/csv');
    const csvBody = await exportRes.text();
    expect(csvBody).toContain('Order ID,Created At,Status');
  });
});
