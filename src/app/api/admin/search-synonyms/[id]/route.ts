import { NextResponse } from 'next/server';
import { z } from 'zod';
import { isSupabaseConfigured } from '@/lib/env';
import { invalidatePublicSearchCache } from '@/lib/products/search';
import { normalizeSearchText } from '@/lib/products/search-normalize';
import { invalidateSynonymCache } from '@/lib/products/synonyms';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

const patchSynonymSchema = z.object({
  term: z.string().trim().min(2).max(100).optional(),
  alias: z.string().trim().min(2).max(100).optional(),
  enabled: z.boolean().optional(),
  needs_review: z.boolean().optional(),
  notes: z.string().trim().max(240).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await context.params;
    const body = await request.json().catch(() => null);
    const parsed = patchSynonymSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid update payload' },
        { status: 400 }
      );
    }

    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
    }

    const patch: Record<string, unknown> = {};
    if (parsed.data.term !== undefined) patch.term = normalizeSearchText(parsed.data.term);
    if (parsed.data.alias !== undefined) patch.alias = normalizeSearchText(parsed.data.alias);
    if (parsed.data.enabled !== undefined) patch.enabled = parsed.data.enabled;
    if (parsed.data.needs_review !== undefined) patch.needs_review = parsed.data.needs_review;
    if (parsed.data.notes !== undefined) patch.notes = parsed.data.notes;

    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('search_synonyms')
      .update(patch)
      .eq('id', id)
      .select('id, term, alias, needs_review, enabled, notes, created_at, updated_at')
      .single();

    if (error) {
      return logAndSanitizeError(
        'api/admin/search-synonyms:patch',
        error,
        'Unable to update synonym mapping.'
      );
    }

    invalidateSynonymCache();
    invalidatePublicSearchCache();
    return NextResponse.json({ synonym: data });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/search-synonyms:patch',
      err,
      'Unable to update synonym mapping.'
    );
  }
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { id } = await context.params;
    if (!isSupabaseConfigured()) {
      return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
    }

    const supabase = createAdminClient();
    const { error } = await supabase.from('search_synonyms').delete().eq('id', id);

    if (error) {
      return logAndSanitizeError(
        'api/admin/search-synonyms:delete',
        error,
        'Unable to delete synonym mapping.'
      );
    }

    invalidateSynonymCache();
    invalidatePublicSearchCache();
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/search-synonyms:delete',
      err,
      'Unable to delete synonym mapping.'
    );
  }
}
