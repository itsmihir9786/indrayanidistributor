import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const ORIGINAL_ENV = { ...process.env };

function collectJsFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectJsFiles(full, out);
    else if (entry.isFile() && entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

describe('Privacy, PII isolation, and client bundle checks', () => {
  beforeEach(() => {
    vi.resetModules();
    process.env = { ...ORIGINAL_ENV };
  });

  it('public buyer search and verify routes never return buyer grade, phone, email, or address', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';
    process.env.BUYER_SESSION_SECRET = '0123456789abcdef0123456789abcdef';

    process.env.DEMO_MODE = 'true';
    process.env.DEMO_ALERT_EMAIL = 'secret-demo-alerts@example.com';
    process.env.DEMO_ALERT_WHATSAPP = '919800007777';

    const fullBuyerRow = {
      id: '11111111-1111-4111-8111-111111111111',
      name: 'Shree Medical Stores',
      normalized_name: 'shree medical stores',
      type: 'medical',
      grade: 'D',
      grade_notes: 'Internal credit warning',
      phone: '+919822012345',
      whatsapp: '+919822012345',
      email: 'private-buyer@example.com',
      address: '123 Secret Lane',
      area: 'Station Road',
      city: 'Pune',
      gstin: '27AABCU9603R1ZM',
      drug_licence_no: 'MH-20B-99999',
      active: true,
    };

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        rpc: async (fn: string) => {
          if (fn === 'search_buyers_public') {
            return {
              data: [
                {
                  id: fullBuyerRow.id,
                  name: fullBuyerRow.name,
                  type: fullBuyerRow.type,
                  area: fullBuyerRow.area,
                  city: fullBuyerRow.city,
                  // Even if a rogue query returned extra columns, sanitizer strips them:
                  grade: fullBuyerRow.grade,
                  phone: fullBuyerRow.phone,
                  email: fullBuyerRow.email,
                },
              ],
              error: null,
            };
          }
          return { data: [], error: null };
        },
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      show_rates: true,
                      require_phone_verification: true,
                      shop_name: 'Indrayani Distributor',
                      admin_email: 'secret-owner@example.com',
                      admin_whatsapp: '919988776655',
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
                  maybeSingle: async () => ({ data: fullBuyerRow, error: null }),
                }),
              }),
            };
          }
          if (table === 'verification_attempts') {
            return {
              select: () => ({
                eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
              }),
              delete: () => ({ eq: async () => ({ error: null }) }),
            };
          }
          if (table === 'pending_registrations') {
            return {
              insert: async () => ({ error: null }),
            };
          }
          if (table === 'notification_logs') {
            return {
              insert: async () => ({ error: null }),
            };
          }
          return {};
        },
      }),
    }));

    const { GET: searchBuyers } = await import('@/app/api/buyers/search/route');
    const searchRes = await searchBuyers(new Request('http://localhost/api/buyers/search?q=shree'));
    expect(searchRes.status).toBe(200);
    const searchText = await searchRes.text();
    const searchJson = JSON.parse(searchText);
    expect(searchJson.suggestions).toHaveLength(1);
    expect(Object.keys(searchJson.suggestions[0]).sort()).toEqual([
      'area',
      'city',
      'id',
      'name',
      'type',
    ]);
    expect(searchText).not.toContain(fullBuyerRow.phone);
    expect(searchText).not.toContain(fullBuyerRow.email);
    expect(searchText).not.toContain('grade');

    const { POST: verifyBuyer } = await import('@/app/api/buyers/verify/route');
    const verifyRes = await verifyBuyer(
      new Request('http://localhost/api/buyers/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ buyerId: fullBuyerRow.id, last4: '2345' }),
      })
    );
    expect(verifyRes.status).toBe(200);
    const verifyText = await verifyRes.text();
    const verifyJson = JSON.parse(verifyText);
    expect(Object.keys(verifyJson.buyer).sort()).toEqual([
      'area',
      'buyerId',
      'city',
      'name',
      'type',
    ]);
    for (const forbidden of [
      fullBuyerRow.phone,
      fullBuyerRow.email,
      fullBuyerRow.address,
      fullBuyerRow.gstin,
      fullBuyerRow.drug_licence_no,
      'grade',
      'grade_notes',
      'Internal credit warning',
    ]) {
      expect(verifyText).not.toContain(forbidden);
    }

    vi.doMock('@/lib/auth/buyer-session', () => ({
      getBuyerSessionFromCookies: async () => ({
        buyerId: fullBuyerRow.id,
        name: fullBuyerRow.name,
        type: 'medical',
        area: fullBuyerRow.area,
        city: fullBuyerRow.city,
        verifiedAt: Date.now(),
        exp: Date.now() + 3600_000,
      }),
    }));
    const { GET: getSession } = await import('@/app/api/buyers/session/route');
    const sessionRes = await getSession();
    expect(sessionRes.status).toBe(200);
    const sessionText = await sessionRes.text();
    expect(sessionText).not.toContain('secret-owner@example.com');
    expect(sessionText).not.toContain('919988776655');
    expect(sessionText).not.toContain('secret-demo-alerts@example.com');
    expect(sessionText).not.toContain('919800007777');
    expect(sessionText).not.toContain('admin_email');
    expect(sessionText).not.toContain('admin_whatsapp');
    expect(sessionText).not.toContain('grade');

    const { POST: registerRequest } = await import('@/app/api/buyers/register-request/route');
    const regRes = await registerRequest(
      new Request('http://localhost/api/buyers/register-request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '198.51.100.88' },
        body: JSON.stringify({
          name: 'Test Pharma',
          type: 'medical',
          phone: '9822012345',
          city: 'Pune',
        }),
      })
    );
    const regText = await regRes.text();
    expect(regRes.status).toBe(201);
    expect(regText).not.toContain('secret-demo-alerts@example.com');
    expect(regText).not.toContain('919800007777');
  });

  it('admin login returns generic errors without leaking role/tech stack and enforces lockout', async () => {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-test';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-test';

    vi.doMock('@/lib/supabase/server', () => ({
      createSupabaseServerClient: async () => ({
        auth: {
          signInWithPassword: async () => ({
            data: { user: null },
            error: { message: 'Supabase Auth error: invalid grant' },
          }),
          signOut: async () => ({ error: null }),
        },
      }),
    }));

    const { POST: adminLogin } = await import('@/app/api/admin/login/route');

    for (let i = 0; i < 4; i++) {
      const res = await adminLogin(
        new Request('http://localhost/api/admin/login', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-forwarded-for': '198.51.100.77',
          },
          body: JSON.stringify({ email: 'test-lock@example.com', password: 'wrong' }),
        })
      );
      expect(res.status).toBe(401);
      const body = await res.json();
      expect(body.error).toBe('Incorrect email or password');
      expect(JSON.stringify(body).toLowerCase()).not.toContain('supabase');
    }

    const fifthRes = await adminLogin(
      new Request('http://localhost/api/admin/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-forwarded-for': '198.51.100.77',
        },
        body: JSON.stringify({ email: 'test-lock@example.com', password: 'wrong' }),
      })
    );
    expect(fifthRes.status).toBe(429);
  });

  it('production client bundle contains no admin email, admin number, or server secret names', () => {
    const chunksDir = path.join(process.cwd(), '.next', 'static', 'chunks');
    expect(fs.existsSync(chunksDir)).toBe(true);
    const jsFiles = collectJsFiles(chunksDir);
    expect(jsFiles.length).toBeGreaterThan(0);

    // Load .env.local without mutating process.env globally so actual configured values are checked too
    const envLocalPath = path.join(process.cwd(), '.env.local');
    const localEnv = fs.existsSync(envLocalPath)
      ? dotenv.parse(fs.readFileSync(envLocalPath, 'utf8'))
      : {};

    const forbiddenStrings = new Set<string>([
      'ADMIN_EMAIL',
      'ADMIN_WHATSAPP_NUMBER',
      'ADMIN_INITIAL_PASSWORD',
      'SMTP_HOST',
      'SMTP_USER',
      'SMTP_PASS',
      'WHATSAPP_TOKEN',
      'WHATSAPP_PHONE_NUMBER_ID',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SUPABASE_SECRET_KEY',
      'BUYER_SESSION_SECRET',
      'TWILIO_AUTH_TOKEN',
      'TWILIO_ACCOUNT_SID',
      'DEMO_MODE',
      'DEMO_ALERT_EMAIL',
      'DEMO_ALERT_WHATSAPP',
    ]);

    for (const k of [
      'ADMIN_EMAIL',
      'ADMIN_WHATSAPP_NUMBER',
      'ADMIN_INITIAL_PASSWORD',
      'SMTP_USER',
      'SMTP_PASS',
      'WHATSAPP_TOKEN',
      'WHATSAPP_PHONE_NUMBER_ID',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SUPABASE_SECRET_KEY',
      'BUYER_SESSION_SECRET',
      'DEMO_ALERT_EMAIL',
      'DEMO_ALERT_WHATSAPP',
    ]) {
      const val = (localEnv[k] || process.env[k] || '').trim();
      if (val.length >= 4) forbiddenStrings.add(val);
    }

    for (const file of jsFiles) {
      const content = fs.readFileSync(file, 'utf8');
      for (const secret of Array.from(forbiddenStrings)) {
        if (content.includes(secret)) {
          throw new Error(
            `Forbidden secret/admin identifier "${secret.slice(0, 8)}..." found in client bundle: ${path.relative(
              process.cwd(),
              file
            )}`
          );
        }
      }
    }

    // Confirm browser source maps are not emitted in production chunks
    const mapFiles: string[] = [];
    const walkMaps = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walkMaps(full);
        else if (entry.name.endsWith('.map')) mapFiles.push(full);
      }
    };
    walkMaps(chunksDir);
    expect(mapFiles).toHaveLength(0);
  });
});
