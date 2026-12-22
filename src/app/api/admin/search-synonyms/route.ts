import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/env';
import { invalidatePublicSearchCache } from '@/lib/products/search';
import { normalizeSearchText } from '@/lib/products/search-normalize';
import { DEFAULT_SEARCH_SYNONYMS, invalidateSynonymCache } from '@/lib/products/synonyms';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

const createSynonymSchema = z.object({
  term: z.string().trim().min(2, 'Canonical term is required').max(100),
  alias: z.string().trim().min(2, 'Alias or brand name is required').max(100),
  notes: z.string().trim().max(240).nullable().optional(),
  enabled: z.boolean().optional().default(true),
  needs_review: z.boolean().optional().default(false),
});

function buildDefaultFallbackRows() {
  const now = new Date().toISOString();
  return DEFAULT_SEARCH_SYNONYMS.map((s, idx) => ({
    id: `default-${idx + 1}`,
    term: s.term,
    alias: s.alias,
    needs_review: true,
    enabled: true,
    notes: s.notes,
    created_at: now,
    updated_at: now,
  }));
}

export async function GET() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!isSupabaseConfigured()) {
      return NextResponse.json({
        synonyms: buildDefaultFallbackRows(),
        migrationRequired: false,
        readOnlyPreview: true,
      });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('search_synonyms')
      .select('id, term, alias, needs_review, enabled, notes, created_at, updated_at')
      .order('needs_review', { ascending: false })
      .order('term', { ascending: true })
      .order('alias', { ascending: true })
      .limit(1000);

    if (error) {
      // Table not yet migrated in Supabase -> preview built-in default synonyms safely
      return NextResponse.json({
        synonyms: buildDefaultFallbackRows(),
        migrationRequired: true,
        readOnlyPreview: true,
      });
    }

    return NextResponse.json({
      synonyms: data || [],
      migrationRequired: false,
      readOnlyPreview: false,
    });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/search-synonyms:get',
      err,
      'Unable to load search synonyms.'
    );
  }
}

export async function POST(request: Request) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    const parsed = createSynonymSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid synonym entry' },
        { status: 400 }
      );
    }

    const term = normalizeSearchText(parsed.data.term);
    const alias = normalizeSearchText(parsed.data.alias);
    if (!term || !alias || term === alias) {
      return NextResponse.json(
        { error: 'Term and alias must be distinct non-empty words.' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
    }

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('search_synonyms')
      .insert({
        term,
        alias,
        notes: parsed.data.notes || null,
        enabled: parsed.data.enabled,
        needs_review: parsed.data.needs_review,
      })
      .select('id, term, alias, needs_review, enabled, notes, created_at, updated_at')
      .single();

    if (error) {
      if (error.code === '23505') {
        return NextResponse.json(
          { error: `Mapping "${term} → ${alias}" already exists.` },
          { status: 409 }
        );
      }
      return logAndSanitizeError(
        'api/admin/search-synonyms:post',
        error,
        'Unable to create synonym mapping. Ensure migration 0008 has been applied.'
      );
    }

    invalidateSynonymCache();
    invalidatePublicSearchCache();
    return NextResponse.json({ synonym: data }, { status: 201 });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/search-synonyms:post',
      err,
      'Unable to create synonym mapping.'
    );
  }
}
