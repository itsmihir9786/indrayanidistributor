import { buildNormalizedName, trigramSimilarity } from '@/lib/clean';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { createAdminClient } from '@/lib/supabase/admin';
import type { BuyerType, PublicBuyerSuggestion } from '@/lib/supabase/types';

/**
 * Explicit allowlist sanitizer: guarantees phone, address, GSTIN, DL no,
 * grade, and grade_notes are NEVER present in public buyer payloads.
 */
export function toPublicBuyerSuggestion(row: {
  id: string;
  name: string;
  type: string;
  area?: string | null;
  city?: string | null;
}): PublicBuyerSuggestion {
  const validType: BuyerType =
    row.type === 'hospital' || row.type === 'clinic' || row.type === 'medical' || row.type === 'other'
      ? row.type
      : 'medical';

  return {
    id: String(row.id),
    name: String(row.name),
    type: validType,
    area: row.area ? String(row.area) : null,
    city: row.city ? String(row.city) : null,
  };
}

export interface BuyerSearchCandidate {
  id: string;
  name: string;
  normalized_name?: string;
  type: string;
  area?: string | null;
  city?: string | null;
  active?: boolean;
}

/**
 * Pure prefix + trigram scorer for buyer suggestions (used in tests and client/server ranking).
 * Returns max 8 sanitized suggestions.
 */
export function rankAndFilterBuyerSuggestions(
  candidates: BuyerSearchCandidate[],
  rawQuery: string,
  maxResults = 8
): PublicBuyerSuggestion[] {
  const q = buildNormalizedName(rawQuery);
  if (q.length < 2) return [];

  const qTokens = q.split(' ').filter(Boolean);
  const scored: { item: PublicBuyerSuggestion; score: number }[] = [];

  for (const c of candidates) {
    if (c.active === false) continue;
    const norm = c.normalized_name || buildNormalizedName(c.name);
    if (!norm) continue;

    let score = 0;
    if (norm.startsWith(q)) {
      score += 3.0;
    } else if (norm.includes(` ${q}`)) {
      score += 2.2;
    } else if (norm.includes(q)) {
      score += 1.6;
    }

    // Token prefix matching (e.g. "shree med" -> tokens "shree", "med" match "shree medical...")
    const nameTokens = norm.split(' ').filter(Boolean);
    const tokenHits = qTokens.filter((qt) => nameTokens.some((nt) => nt.startsWith(qt))).length;
    if (tokenHits === qTokens.length && qTokens.length > 0) {
      score += 1.5;
    } else if (tokenHits > 0) {
      score += (tokenHits / qTokens.length) * 0.6;
    }

    const tri = trigramSimilarity(norm, q);
    // Also check trigram similarity against leading substring of similar length for partial queries
    const prefixSlice = norm.slice(0, Math.min(norm.length, q.length + 4));
    const prefixTri = trigramSimilarity(prefixSlice, q);
    const bestTri = Math.max(tri, prefixTri);

    if (bestTri >= 0.22) {
      score += bestTri * 1.4;
    }

    if (score >= 0.35) {
      scored.push({
        item: toPublicBuyerSuggestion(c),
        score,
      });
    }
  }

  scored.sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.001) return b.score - a.score;
    return a.item.name.localeCompare(b.item.name);
  });

  return scored.slice(0, Math.min(Math.max(maxResults, 1), 8)).map((s) => s.item);
}

/**
 * Server-only lookup using Postgres pg_trgm + prefix RPC `search_buyers_public`.
 */
export async function searchBuyersInDb(rawQuery: string): Promise<PublicBuyerSuggestion[]> {
  const q = buildNormalizedName(rawQuery);
  if (q.length < 2) return [];

  if (!isSupabaseConfigured()) {
    const store = getLocalStore();
    return rankAndFilterBuyerSuggestions(store.buyers, rawQuery, 8);
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase.rpc('search_buyers_public', {
    query_text: q,
    max_results: 8,
  });

  if (error) {
    throw new Error(`Buyer search failed: ${error.message}`);
  }

  return ((data || []) as BuyerSearchCandidate[]).slice(0, 8).map(toPublicBuyerSuggestion);
}
