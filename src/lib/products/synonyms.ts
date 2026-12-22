import { isSupabaseConfigured } from '@/lib/env';
import { createAdminClient } from '@/lib/supabase/admin';
import type { SearchSynonymRow } from '@/lib/supabase/types';
import { bestTokenTrigramSimilarity, normalizeSearchText } from './search-normalize';

export interface SeedSynonymSpec {
  term: string;
  alias: string;
  notes: string;
}

export const DEFAULT_SEARCH_SYNONYMS: SeedSynonymSpec[] = [
  // Paracetamol / Acetaminophen / PCM
  { term: 'paracetamol', alias: 'acetaminophen', notes: 'Generic chemical alias' },
  { term: 'paracetamol', alias: 'pcm', notes: 'Common pharmacy abbreviation' },
  { term: 'paracetamol', alias: 'para', notes: 'Short salt name used in catalogue' },
  { term: 'paracetamol', alias: 'dolo', notes: 'Popular paracetamol brand' },
  { term: 'paracetamol', alias: 'crocin', notes: 'Popular paracetamol brand' },
  { term: 'paracetamol', alias: 'calpol', notes: 'Paracetamol tablet/syrup brand' },
  { term: 'paracetamol', alias: 'pacimol', notes: 'Paracetamol brand' },
  { term: 'paracetamol', alias: 'paracip', notes: 'Cipla paracetamol brand' },
  { term: 'paracetamol', alias: 'febrex', notes: 'Paracetamol cold/fever combo brand' },
  { term: 'paracetamol', alias: 'metacin', notes: 'Paracetamol brand' },
  { term: 'paracetamol', alias: 'p 500', notes: 'Common paracetamol 500mg shorthand' },
  { term: 'paracetamol', alias: 'p 650', notes: 'Common paracetamol 650mg shorthand' },
  { term: 'paracetamol', alias: 'p500', notes: 'Compact paracetamol 500mg shorthand' },
  { term: 'paracetamol', alias: 'p650', notes: 'Compact paracetamol 650mg shorthand' },
  { term: 'paracetamol', alias: 'sumo', notes: 'Nimesulide + paracetamol / pain relief brand' },
  { term: 'paracetamol', alias: 'fepanil', notes: 'Paracetamol brand' },
  { term: 'paracetamol', alias: 'paraboost', notes: 'In-stock paracetamol brand in catalogue' },
  { term: 'paracetamol', alias: 'cetacin', notes: 'Paracetamol brand in catalogue' },
  { term: 'paracetamol', alias: 'glenpar', notes: 'Glenmark paracetamol brand in catalogue' },
  { term: 'paracetamol', alias: 'himol', notes: 'Loose paracetamol brand in catalogue' },
  { term: 'paracetamol', alias: 'neomol', notes: 'Paracetamol IV/injection brand in catalogue' },
  { term: 'paracetamol', alias: 'cipmol', notes: 'Cipla paracetamol IV brand in catalogue' },

  // Ibuprofen
  { term: 'ibuprofen', alias: 'brufen', notes: 'Popular ibuprofen brand' },
  { term: 'ibuprofen', alias: 'ibugesic', notes: 'Cipla ibuprofen brand' },
  { term: 'ibuprofen', alias: 'combiflam', notes: 'Ibuprofen + paracetamol brand' },
  { term: 'ibuprofen', alias: 'ibu', notes: 'Common ibuprofen abbreviation' },

  // Diclofenac
  { term: 'diclofenac', alias: 'voveran', notes: 'Popular diclofenac brand' },
  { term: 'diclofenac', alias: 'dynapar', notes: 'Diclofenac injection/tablet brand' },
  { term: 'diclofenac', alias: 'diclo', notes: 'Short salt name used in catalogue' },
  { term: 'diclofenac', alias: 'dologesic', notes: 'Micro Labs diclofenac + paracetamol brand' },
  { term: 'diclofenac', alias: 'diclogem', notes: 'Diclofenac + paracetamol brand in catalogue' },

  // Amoxicillin
  { term: 'amoxicillin', alias: 'amoxycillin', notes: 'Alternate British spelling' },
  { term: 'amoxicillin', alias: 'mox', notes: 'Popular amoxicillin brand' },
  { term: 'amoxicillin', alias: 'novamox', notes: 'Cipla amoxicillin brand' },
  { term: 'amoxicillin', alias: 'almox', notes: 'Alkem amoxicillin brand in catalogue' },
  { term: 'amoxicillin', alias: 'moxikem', notes: 'Alkem amoxicillin brand in catalogue' },
  { term: 'amoxicillin', alias: 'augmentin', notes: 'Amoxicillin + clavulanate brand' },
  { term: 'amoxicillin', alias: 'clavam', notes: 'Amoxicillin + clavulanate brand' },

  // Azithromycin
  { term: 'azithromycin', alias: 'azithral', notes: 'Alembic azithromycin brand' },
  { term: 'azithromycin', alias: 'azee', notes: 'Cipla azithromycin brand' },
  { term: 'azithromycin', alias: 'azicip', notes: 'Cipla azithromycin brand in catalogue' },
  { term: 'azithromycin', alias: 'azax', notes: 'Ranbaxy azithromycin brand in catalogue' },
  { term: 'azithromycin', alias: 'azivee', notes: 'Vyali azithromycin brand in catalogue' },

  // Cetirizine
  { term: 'cetirizine', alias: 'cetrizine', notes: 'Common spelling variant' },
  { term: 'cetirizine', alias: 'cetzine', notes: 'Popular cetirizine brand' },
  { term: 'cetirizine', alias: 'okacet', notes: 'Cipla cetirizine brand' },
  { term: 'cetirizine', alias: 'alerid', notes: 'Cipla cetirizine brand' },
  { term: 'cetirizine', alias: 'incid', notes: 'Cetirizine brand' },

  // Pantoprazole
  { term: 'pantoprazole', alias: 'pan', notes: 'Short brand / generic shorthand' },
  { term: 'pantoprazole', alias: 'pan 40', notes: 'Alkem pantoprazole 40mg brand' },
  { term: 'pantoprazole', alias: 'pantocid', notes: 'Sun Pharma pantoprazole brand' },
  { term: 'pantoprazole', alias: 'pantop', notes: 'Aristo pantoprazole brand' },
  { term: 'pantoprazole', alias: 'pantozen', notes: 'Pantoprazole brand in catalogue' },
  { term: 'pantoprazole', alias: 'pantodac', notes: 'Zydus pantoprazole brand' },

  // Omeprazole
  { term: 'omeprazole', alias: 'omez', notes: 'Dr Reddy omeprazole brand' },
  { term: 'omeprazole', alias: 'ocid', notes: 'Zydus omeprazole brand' },
  { term: 'omeprazole', alias: 'omesec', notes: 'Omeprazole brand' },

  // Metformin
  { term: 'metformin', alias: 'glycomet', notes: 'USV metformin brand' },
  { term: 'metformin', alias: 'glucophage', notes: 'Metformin brand' },
  { term: 'metformin', alias: 'glyciphage', notes: 'Franco-Indian metformin brand' },
  { term: 'metformin', alias: 'obimet', notes: 'Metformin brand' },

  // Amlodipine
  { term: 'amlodipine', alias: 'amlong', notes: 'Micro Labs amlodipine brand' },
  { term: 'amlodipine', alias: 'amlopres', notes: 'Cipla amlodipine brand' },
  { term: 'amlodipine', alias: 'stamlo', notes: 'Dr Reddy amlodipine brand' },
  { term: 'amlodipine', alias: 'amlovas', notes: 'Macleods amlodipine brand' },

  // ORS
  { term: 'ors', alias: 'oral rehydration', notes: 'Full generic description' },
  { term: 'ors', alias: 'electral', notes: 'FDC ORS brand' },
  { term: 'ors', alias: 'enerzal', notes: 'Oral rehydration energy drink brand' },
  { term: 'ors', alias: 'walyte', notes: 'Wallace ORS brand' },
];

export interface NormalizedSynonymPair {
  term: string;
  alias: string;
}

const DEFAULT_PAIRS: NormalizedSynonymPair[] = DEFAULT_SEARCH_SYNONYMS.map((s) => ({
  term: normalizeSearchText(s.term),
  alias: normalizeSearchText(s.alias),
})).filter((s) => s.term && s.alias);

let cachedPairs: NormalizedSynonymPair[] | null = null;
let cacheExpiresAt = 0;

export function invalidateSynonymCache() {
  cachedPairs = null;
  cacheExpiresAt = 0;
}

export async function loadActiveSynonymPairs(): Promise<NormalizedSynonymPair[]> {
  if (cachedPairs && Date.now() < cacheExpiresAt) {
    return cachedPairs;
  }

  if (!isSupabaseConfigured()) {
    return DEFAULT_PAIRS;
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('search_synonyms')
      .select('term, alias')
      .eq('enabled', true)
      .limit(1000);

    if (error || !Array.isArray(data) || data.length === 0) {
      cachedPairs = DEFAULT_PAIRS;
      cacheExpiresAt = Date.now() + 30_000;
      return DEFAULT_PAIRS;
    }

    const pairs = (data as Pick<SearchSynonymRow, 'term' | 'alias'>[])
      .map((r) => ({
        term: normalizeSearchText(r.term),
        alias: normalizeSearchText(r.alias),
      }))
      .filter((r) => r.term && r.alias);

    cachedPairs = pairs.length > 0 ? pairs : DEFAULT_PAIRS;
    cacheExpiresAt = Date.now() + 60_000;
    return cachedPairs;
  } catch {
    return DEFAULT_PAIRS;
  }
}

/**
 * Expands core query tokens (including prefix & trigram matches against synonym dictionary)
 * into a set of canonical group terms and equivalent aliases.
 */
export function buildSynonymExpansion(
  coreTokens: string[],
  rawNormalizedQuery: string,
  pairs: NormalizedSynonymPair[]
): {
  matchedCanonicalTerms: string[];
  expandedTerms: string[];
} {
  if (pairs.length === 0) {
    return { matchedCanonicalTerms: [], expandedTerms: [] };
  }

  // Group aliases by canonical term
  const groupMap = new Map<string, Set<string>>();
  for (const { term, alias } of pairs) {
    if (!groupMap.has(term)) groupMap.set(term, new Set([term]));
    groupMap.get(term)!.add(alias);
  }

  const matchedGroups = new Set<string>();

  for (const [term, members] of Array.from(groupMap.entries())) {
    const memberList = Array.from(members);

    // Check multi-word phrase matches like "p 500" or "oral rehydration"
    for (const m of memberList) {
      if (m.includes(' ') && rawNormalizedQuery.includes(m)) {
        matchedGroups.add(term);
        break;
      }
    }
    if (matchedGroups.has(term)) continue;

    // Check individual core tokens (exact, prefix for >=3 chars, or trigram typo for >=4 chars)
    for (const qTok of coreTokens) {
      if (qTok.length < 2) continue;
      let hit = false;
      for (const m of memberList) {
        if (m === qTok) {
          hit = true;
          break;
        }
        // Prefix match: e.g. "parac" -> "paracetamol" or "paracip"
        if (qTok.length >= 3 && m.startsWith(qTok)) {
          hit = true;
          break;
        }
        // Fuzzy typo tolerance on synonym vocabulary: e.g. "parcetamol" -> "paracetamol"
        if (qTok.length >= 4 && bestTokenTrigramSimilarity(qTok, [m]) >= 0.42) {
          hit = true;
          break;
        }
      }
      if (hit) {
        matchedGroups.add(term);
        break;
      }
    }
  }

  const expandedSet = new Set<string>();
  for (const term of Array.from(matchedGroups)) {
    const members = groupMap.get(term);
    if (!members) continue;
    for (const m of Array.from(members)) {
      expandedSet.add(m);
    }
  }

  return {
    matchedCanonicalTerms: Array.from(matchedGroups),
    expandedTerms: Array.from(expandedSet),
  };
}
