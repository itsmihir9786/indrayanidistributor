import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createSignedBuyerToken, BUYER_SESSION_COOKIE } from '@/lib/auth/buyer-session';
import { createSignedAdminToken, ADMIN_SESSION_COOKIE } from '@/lib/auth/admin-session';

const ORIGINAL_ENV = { ...process.env };

describe('Stage 3: Shared buyer password & admin sign-in security', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env = { ...ORIGINAL_ENV };
    process.env.BUYER_SESSION_SECRET = 'test-session-secret-min-32-chars-ok';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.indrayanidistributors.com';
  });

  it('disables buyer sign-in cleanly (503) when BUYER_SHARED_PASSWORD is unset', async () => {
    delete process.env.BUYER_SHARED_PASSWORD;

    const { POST: verifyPOST } = await import('@/app/api/buyers/verify/route');
    const res = await verifyPOST(
      new Request('https://www.indrayanidistributors.com/api/buyers/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
        body: JSON.stringify({
          buyerId: '11111111-1111-4111-8111-111111111111',
          password: 'any-password',
        }),
      })
    );

    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.buyerSignInDisabled).toBe(true);
  });

  it('rejects wrong buyer shared password, enforces 5-attempt lockout (429), and sets cookie on correct password', async () => {
    process.env.BUYER_SHARED_PASSWORD = 'ShopAccess!Secret99';

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => false,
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

    const { getLocalStore } = await import('@/lib/local-store');
    const firstBuyer = getLocalStore().buyers[0];
    expect(firstBuyer).toBeDefined();

    const { POST: verifyPOST } = await import('@/app/api/buyers/verify/route');

    // 4 wrong attempts return generic 401
    for (let i = 0; i < 4; i++) {
      const badRes = await verifyPOST(
        new Request('https://www.indrayanidistributors.com/api/buyers/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
          body: JSON.stringify({ buyerId: firstBuyer.id, password: 'wrong-password' }),
        })
      );
      expect(badRes.status).toBe(401);
      const errBody = await badRes.json();
      expect(errBody.error).toBe('Incorrect shop access password.');
    }

    // 5th wrong attempt triggers lockout (429)
    const lockRes = await verifyPOST(
      new Request('https://www.indrayanidistributors.com/api/buyers/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.11' },
        body: JSON.stringify({ buyerId: firstBuyer.id, password: 'wrong-password' }),
      })
    );
    expect(lockRes.status).toBe(429);

    // Correct password works for another IP / buyer after valid submission
    const secondBuyer = getLocalStore().buyers[1] || firstBuyer;
    const okRes = await verifyPOST(
      new Request('https://www.indrayanidistributors.com/api/buyers/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.12' },
        body: JSON.stringify({ buyerId: secondBuyer.id, password: 'ShopAccess!Secret99' }),
      })
    );
    expect(okRes.status).toBe(200);
    const setCookie = okRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain(BUYER_SESSION_COOKIE);
    expect(setCookie).not.toContain('ShopAccess!Secret99');
  });

  it('validates ADMIN_LOGIN_PASSWORD with timing-safe comparison, warns if <12 chars, and sets admin session cookie', async () => {
    process.env.ADMIN_LOGIN_PASSWORD = 'short-pass';
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});

    const { POST: adminLoginPOST } = await import('@/app/api/admin/login/route');

    const badRes = await adminLoginPOST(
      new Request('https://www.indrayanidistributors.com/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.20' },
        body: JSON.stringify({ password: 'wrong-admin-password' }),
      })
    );
    expect(badRes.status).toBe(401);
    const badBody = await badRes.json();
    expect(badBody.error).toBe('Incorrect password');
    expect(JSON.stringify(badBody)).not.toContain('12 characters');
    expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('shorter than 12 characters'));

    const okRes = await adminLoginPOST(
      new Request('https://www.indrayanidistributors.com/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '203.0.113.21' },
        body: JSON.stringify({ password: 'short-pass' }),
      })
    );
    expect(okRes.status).toBe(200);
    const setCookie = okRes.headers.get('set-cookie') || '';
    expect(setCookie).toContain(ADMIN_SESSION_COOKIE);
    warnSpy.mockRestore();
  });

  it('blocks buyer session cookies and forged admin cookies from opening /api/admin/* routes', async () => {
    const buyerToken = createSignedBuyerToken({
      id: '11111111-1111-4111-8111-111111111111',
      name: 'SHREE MEDICAL',
      type: 'medical',
      area: 'Pune',
      city: 'Pune',
    });

    const forgedCookieValue = `${createSignedAdminToken().split('.')[0]}.forged-signature`;

    let activeCookieHeader: Record<string, string> = {
      [BUYER_SESSION_COOKIE]: buyerToken,
    };

    vi.doMock('next/headers', () => ({
      cookies: async () => ({
        get: (name: string) =>
          activeCookieHeader[name] ? { value: activeCookieHeader[name] } : undefined,
        getAll: () =>
          Object.entries(activeCookieHeader).map(([name, value]) => ({ name, value })),
        set: () => {},
      }),
    }));

    vi.doMock('@/lib/env', () => ({
      isSupabaseConfigured: () => false,
      isDemoMode: () => false,
      getPublicEnv: () => ({
        NEXT_PUBLIC_SUPABASE_URL: 'https://example.supabase.co',
        NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        NEXT_PUBLIC_SITE_URL: 'https://www.indrayanidistributors.com',
      }),
    }));

    const { GET: adminMeGET } = await import('@/app/api/admin/me/route');

    // Buyer cookie cannot access /api/admin/me
    const buyerTry = await adminMeGET();
    expect(buyerTry.status).toBe(401);

    // Forged admin token cannot access /api/admin/me
    activeCookieHeader = { [ADMIN_SESSION_COOKIE]: forgedCookieValue };
    const forgedTry = await adminMeGET();
    expect(forgedTry.status).toBe(401);

    // Buyer token copied into ADMIN_SESSION_COOKIE cannot access /api/admin/me
    activeCookieHeader = { [ADMIN_SESSION_COOKIE]: buyerToken };
    const swappedTry = await adminMeGET();
    expect(swappedTry.status).toBe(401);

    // Valid signed admin cookie IS accepted
    activeCookieHeader = { [ADMIN_SESSION_COOKIE]: createSignedAdminToken() };
    const validTry = await adminMeGET();
    expect(validTry.status).toBe(200);
  });
});
