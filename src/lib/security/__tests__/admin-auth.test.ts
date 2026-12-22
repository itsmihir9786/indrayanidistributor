import { beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGINAL_ENV = { ...process.env };

describe('Admin login & password change security', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  it('ignores any shared demo code when DEMO_MODE is false or unset and returns generic error on wrong password', async () => {
    delete process.env.DEMO_MODE;
    process.env.DEMO_LOGIN_CODE = 'TEST-DEMO-CODE-9999';

    vi.doMock('@/lib/supabase/server', () => ({
      createSupabaseServerClient: async () => ({
        auth: {
          signInWithPassword: async () => ({
            data: { user: null },
            error: { message: 'Invalid login credentials' },
          }),
          signOut: async () => ({ error: null }),
        },
      }),
    }));
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({}),
    }));

    const { POST } = await import('@/app/api/admin/login/route');

    const res = await POST(
      new Request('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.41',
        },
        body: JSON.stringify({
          email: 'owner@indrayani.test',
          password: 'TEST-DEMO-CODE-9999',
        }),
      })
    );

    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('Incorrect email or password');

    // Also verify explicit DEMO_MODE=false behaves identically
    process.env.DEMO_MODE = 'false';
    const resFalse = await POST(
      new Request('http://localhost:3000/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.42',
        },
        body: JSON.stringify({
          email: 'owner@indrayani.test',
          password: 'TEST-DEMO-CODE-9999',
        }),
      })
    );
    expect(resFalse.status).toBe(401);
    expect((await resFalse.json()).error).toBe('Incorrect email or password');
  });

  it('enforces lockout (429) after repeated failed login attempts', async () => {
    vi.doMock('@/lib/supabase/server', () => ({
      createSupabaseServerClient: async () => ({
        auth: {
          signInWithPassword: async () => ({
            data: { user: null },
            error: { message: 'Invalid login credentials' },
          }),
          signOut: async () => ({ error: null }),
        },
      }),
    }));
    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({}),
    }));

    const { POST } = await import('@/app/api/admin/login/route');

    let lastStatus = 0;
    for (let i = 0; i < 6; i++) {
      const r = await POST(
        new Request('http://localhost:3000/api/admin/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.99',
          },
          body: JSON.stringify({
            email: 'owner@indrayani.test',
            password: 'WrongPassword123',
          }),
        })
      );
      lastStatus = r.status;
    }

    expect(lastStatus).toBe(429);
  });

  it('requires auth, verifies current password, enforces 12+ chars, and signs out other sessions on password change', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-key';

    let currentAdmin: { id: string; email: string } | null = null;
    const signInPasswordCheck = 'CurrentStrongPass!123';
    let updatedPasswordValue: string | null = null;
    let signedOutScope: string | null = null;

    vi.doMock('@supabase/supabase-js', () => ({
      createClient: () => ({
        auth: {
          signInWithPassword: async ({ password }: { password: string }) => {
            if (password === signInPasswordCheck) {
              return { data: { user: { id: 'admin-1' } }, error: null };
            }
            return { data: { user: null }, error: { message: 'Invalid' } };
          },
        },
      }),
    }));

    vi.doMock('@/lib/supabase/server', () => ({
      getAuthenticatedAdmin: async () => currentAdmin,
      createSupabaseServerClient: async () => ({
        auth: {
          signOut: async ({ scope }: { scope?: string } = {}) => {
            signedOutScope = scope || 'local';
            return { error: null };
          },
        },
      }),
    }));

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        auth: {
          admin: {
            updateUserById: async (_id: string, attrs: { password: string }) => {
              updatedPasswordValue = attrs.password;
              return { data: { user: { id: 'admin-1' } }, error: null };
            },
          },
        },
      }),
    }));

    const { POST } = await import('@/app/api/admin/change-password/route');

    // Unauthenticated rejected
    const unauthRes = await POST(
      new Request('http://localhost:3000/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: 'CurrentStrongPass!123',
          newPassword: 'NewStrongPassword!999',
          confirmPassword: 'NewStrongPassword!999',
        }),
      })
    );
    expect(unauthRes.status).toBe(401);

    // Weak password (< 12 chars) rejected
    currentAdmin = { id: 'admin-1', email: 'owner@indrayani.test' };
    const shortRes = await POST(
      new Request('http://localhost:3000/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: 'CurrentStrongPass!123',
          newPassword: 'short',
          confirmPassword: 'short',
        }),
      })
    );
    expect(shortRes.status).toBe(400);

    // Wrong current password rejected
    const wrongCurRes = await POST(
      new Request('http://localhost:3000/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: 'WrongCurrentPassword',
          newPassword: 'NewStrongPassword!999',
          confirmPassword: 'NewStrongPassword!999',
        }),
      })
    );
    expect(wrongCurRes.status).toBe(400);
    expect(updatedPasswordValue).toBeNull();

    // Valid change updates password and signs out other sessions
    const okRes = await POST(
      new Request('http://localhost:3000/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentPassword: signInPasswordCheck,
          newPassword: 'NewStrongPassword!999',
          confirmPassword: 'NewStrongPassword!999',
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const okJson = await okRes.json();
    expect(okJson.ok).toBe(true);
    expect(okJson.signedOutOthers).toBe(true);
    expect(updatedPasswordValue).toBe('NewStrongPassword!999');
    expect(signedOutScope).toBe('others');
  });
});
