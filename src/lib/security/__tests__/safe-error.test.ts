import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logAndSanitizeError, sanitizeClientErrorMessage } from '../safe-error';

describe('Error sanitization (no env/stack/raw error leaks)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('scrubs env var names, stack traces, and Zod dumps with a short reference code', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    const sensitiveErr = new Error(
      'Invalid server environment configuration: [{ "path": ["SUPABASE_SERVICE_ROLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"], "message": "Required" }]\n    at getServerEnv (src/lib/env.ts:51:11)'
    );

    const res = logAndSanitizeError('test/route', sensitiveErr, 'Service temporarily unavailable.');
    expect(res.status).toBe(500);

    const json = await res.json();
    const serialized = JSON.stringify(json);

    expect(json.referenceCode).toMatch(/^ERR-[A-F0-9]{6}$/);
    expect(json.error).toContain(`(Ref: ${json.referenceCode})`);
    expect(serialized).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(serialized).not.toContain('NEXT_PUBLIC_SUPABASE_URL');
    expect(serialized).not.toContain('Invalid server environment configuration');
    expect(serialized).not.toContain('src/lib/env.ts');
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('scrubs client boundary errors when sensitive strings appear', () => {
    const out = sanitizeClientErrorMessage(
      'PostgREST error PGRST301 using SUPABASE_SERVICE_ROLE_KEY at Object.<anonymous>',
      'Catalogue unavailable right now.'
    );
    expect(out).toMatch(/^Catalogue unavailable right now\. \(Ref: ERR-[A-F0-9]{6}\)$/);
    expect(out).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(out).not.toContain('PGRST301');
  });

  it('API routes return sanitized errors without leaking env vars when server env is missing', async () => {
    vi.resetModules();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    vi.doMock('@/lib/products/search', () => ({
      searchProductsPublic: async () => {
        throw new Error(
          'Invalid server environment configuration: NEXT_PUBLIC_SUPABASE_URL SUPABASE_SERVICE_ROLE_KEY'
        );
      },
      getProductFacets: async () => {
        throw new Error('ECONNREFUSED postgres://admin:secret@localhost:5432');
      },
    }));

    vi.doMock('@/lib/buyers/search', () => ({
      searchBuyersInDb: async () => {
        throw new Error('Invalid server environment configuration: SUPABASE_SERVICE_ROLE_KEY');
      },
    }));

    const prodRoute = await import('@/app/api/products/search/route');
    const facetsRoute = await import('@/app/api/products/facets/route');
    const buyerRoute = await import('@/app/api/buyers/search/route');

    const prodRes = await prodRoute.GET(new Request('http://localhost:3000/api/products/search?q=dolo'));
    const facetsRes = await facetsRoute.GET(new Request('http://localhost:3000/api/products/facets'));
    const buyerRes = await buyerRoute.GET(new Request('http://localhost:3000/api/buyers/search?q=shree'));

    for (const r of [prodRes, facetsRes, buyerRes]) {
      expect(r.status).toBe(500);
      const body = await r.json();
      const text = JSON.stringify(body);
      expect(body.referenceCode).toMatch(/^ERR-[A-F0-9]{6}$/);
      expect(body.error).toContain(body.referenceCode);
      expect(text).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
      expect(text).not.toContain('NEXT_PUBLIC_SUPABASE_URL');
      expect(text).not.toContain('postgres://');
      expect(text).not.toContain('ECONNREFUSED');
      expect(text).not.toContain('Invalid server environment');
    }
  });
});
