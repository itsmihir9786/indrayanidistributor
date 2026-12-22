import type { StockStatus } from '@/lib/supabase/types';
import {
  bestTokenTrigramSimilarity,
  extractTokens,
  FORM_TOKENS,
  normalizeSearchText,
  partitionQueryTokens,
  trigramSimilarity,
} from './search-normalize';
import { buildSynonymExpansion, type NormalizedSynonymPair } from './synonyms';

export interface SearchableProductInput {
  id: string;
  name: string;
  company: string | null;
  category: string | null;
  legacy_category?: string | null;
  pack: string | null;
  hsn: string | null;
  mrp?: number | string | null;
  stock_status: StockStatus;
  image_url?: string | null;
  image_thumb_url?: string | null;
}

export interface IndexedProduct<T extends SearchableProductInput> {
  raw: T;
  nameNorm: string;
  nameTokens: string[];
  companyNorm: string;
  companyTokens: string[];
  legacyNorm: string;
  legacyTokens: string[];
  categoryNorm: string;
  packNorm: string;
  allFormTokens: Set<string>;
  allStrengthTokens: Set<string>;
  allTokens: string[];
}

export function indexProductForSearch<T extends SearchableProductInput>(p: T): IndexedProduct<T> {
  const nameNorm = normalizeSearchText(p.name);
  const nameTokens = extractTokens(nameNorm);
  const companyNorm = normalizeSearchText(p.company);
  const companyTokens = extractTokens(companyNorm);
  const legacyNorm = normalizeSearchText(p.legacy_category);
  const legacyTokens = extractTokens(legacyNorm);
  const categoryNorm = normalizeSearchText(p.category);
  const categoryTokens = extractTokens(categoryNorm);
  const packNorm = normalizeSearchText(p.pack);
  const packTokens = extractTokens(packNorm);

  const allFormTokens = new Set<string>();
  const allStrengthTokens = new Set<string>();

  for (const tok of [...nameTokens, ...legacyTokens, ...categoryTokens, ...packTokens]) {
    if (FORM_TOKENS.has(tok)) {
      allFormTokens.add(tok);
    } else if (/^\d+(?:ml|gm|mcg|iu)?$/.test(tok)) {
      allStrengthTokens.add(tok);
    }
  }

  return {
    raw: p,
    nameNorm,
    nameTokens,
    companyNorm,
    companyTokens,
    legacyNorm,
    legacyTokens,
    categoryNorm,
    packNorm,
    allFormTokens,
    allStrengthTokens,
    allTokens: Array.from(new Set([...nameTokens, ...legacyTokens, ...companyTokens, ...packTokens])),
  };
}

function tokenMatchesList(queryTok: string, targetTokens: string[]): { exact: boolean; prefix: boolean } {
  let prefix = false;
  for (const t of targetTokens) {
    if (t === queryTok) return { exact: true, prefix: true };
    if (queryTok.length >= 2 && t.startsWith(queryTok)) {
      prefix = true;
    }
  }
  return { exact: false, prefix };
}

function matchesTermOrAlias(term: string, item: IndexedProduct<SearchableProductInput>): {
  inName: boolean;
  inLegacy: boolean;
  primaryInLegacy: boolean;
} {
  if (term.includes(' ')) {
    const inName = item.nameNorm.includes(term);
    const inLegacy = item.legacyNorm.includes(term);
    return {
      inName,
      inLegacy,
      primaryInLegacy: inLegacy && item.legacyNorm.startsWith(term),
    };
  }

  const nameHit = tokenMatchesList(term, item.nameTokens);
  const legacyHit = tokenMatchesList(term, item.legacyTokens);
  const inName = nameHit.exact || (term.length >= 3 && nameHit.prefix);
  const inLegacy = legacyHit.exact || (term.length >= 3 && legacyHit.prefix);
  const primaryInLegacy =
    inLegacy &&
    (item.legacyTokens[0] === term ||
      (term.length >= 3 && (item.legacyTokens[0] || '').startsWith(term)));

  return { inName, inLegacy, primaryInLegacy };
}

export interface RankedProductMatch<T extends SearchableProductInput> {
  item: IndexedProduct<T>;
  /**
   * 3 = Exact or prefix name match
   * 2 = Salt / composition or brand synonym match
   * 1 = Fuzzy / trigram match
   */
  tier: 1 | 2 | 3;
  subScore: number;
}

export function rankSearchProducts<T extends SearchableProductInput>(
  indexed: IndexedProduct<T>[],
  rawQuery: string,
  synonymPairs: NormalizedSynonymPair[],
  sort: 'relevance' | 'name_asc' | 'name_desc' = 'relevance'
): T[] {
  const qNorm = normalizeSearchText(rawQuery);
  const qTokens = extractTokens(qNorm);

  if (qTokens.length === 0) {
    return indexed.map((i) => i.raw);
  }

  const { coreTokens, strengthTokens, formTokens } = partitionQueryTokens(qTokens);
  const { matchedCanonicalTerms, expandedTerms } = buildSynonymExpansion(
    coreTokens,
    qNorm,
    synonymPairs
  );

  const matches: RankedProductMatch<T>[] = [];

  for (const item of indexed) {
    // When query specifies dosage strengths (e.g. "500", "650", "100ml"), require every strength
    if (strengthTokens.length > 0) {
      const hasAllStrengths = strengthTokens.every((st) => item.allStrengthTokens.has(st));
      if (!hasAllStrengths) continue;
    }

    // When query specifies a dosage form (e.g. "tablet", "syrup", "injection"), honor it
    if (formTokens.length > 0) {
      const hasAllForms = formTokens.every((ft) => item.allFormTokens.has(ft));
      if (!hasAllForms) continue;
    }

    // --- Tier 3 (highest): Exact or prefix product name / company match ---
    const isSingleChar = qNorm.length === 1;
    if (isSingleChar) {
      if (item.nameNorm.startsWith(qNorm)) {
        matches.push({ item, tier: 3, subScore: 500 });
      }
      continue;
    }

    if (item.nameNorm === qNorm) {
      matches.push({ item, tier: 3, subScore: 1000 });
      continue;
    }

    if (item.nameNorm.startsWith(qNorm)) {
      matches.push({ item, tier: 3, subScore: 850 });
      continue;
    }

    // Check if every core token (or full query) matches product name / company directly
    let allCoreInName = coreTokens.length > 0;
    let nameExactHits = 0;
    let namePrefixHits = 0;

    for (const ct of coreTokens) {
      const hit = tokenMatchesList(ct, item.nameTokens);
      if (hit.exact) {
        nameExactHits++;
      } else if (hit.prefix) {
        namePrefixHits++;
      } else if (item.companyTokens.some((c) => c === ct || (ct.length >= 3 && c.startsWith(ct)))) {
        namePrefixHits += 0.5;
      } else {
        allCoreInName = false;
      }
    }

    if (allCoreInName && (nameExactHits > 0 || namePrefixHits >= 1)) {
      const subScore = 600 + nameExactHits * 40 + namePrefixHits * 20;
      matches.push({ item, tier: 3, subScore });
      continue;
    }

    // Also include single-token exact/prefix match on company name cleanly
    if (
      coreTokens.length === 1 &&
      coreTokens[0].length >= 2 &&
      item.companyTokens.some((c) => c.startsWith(coreTokens[0]))
    ) {
      matches.push({ item, tier: 3, subScore: 500 });
      continue;
    }

    // --- Tier 2: Salt / composition (`legacy_category`) & brand synonym match ---
    // Direct multi-field match across name + legacy_category + company + category + pack
    const allCoreDirectAcrossFields =
      coreTokens.length > 0 &&
      coreTokens.every((ct) => {
        const hit = tokenMatchesList(ct, item.allTokens);
        return hit.exact || (ct.length >= 3 && hit.prefix);
      });

    let synonymScore = 0;
    if (expandedTerms.length > 0) {
      for (const canon of matchedCanonicalTerms) {
        const cHit = matchesTermOrAlias(canon, item);
        if (cHit.primaryInLegacy) {
          synonymScore = Math.max(synonymScore, 450);
        } else if (cHit.inName) {
          synonymScore = Math.max(synonymScore, 400);
        } else if (cHit.inLegacy) {
          synonymScore = Math.max(synonymScore, 260);
        }
      }

      if (synonymScore === 0) {
        for (const term of expandedTerms) {
          const hit = matchesTermOrAlias(term, item);
          if (hit.inName && item.legacyTokens.some((lt) => matchedCanonicalTerms.includes(lt))) {
            synonymScore = Math.max(synonymScore, 420);
          } else if (hit.primaryInLegacy) {
            synonymScore = Math.max(synonymScore, 380);
          } else if (hit.inName) {
            synonymScore = Math.max(synonymScore, 300);
          } else if (hit.inLegacy) {
            synonymScore = Math.max(synonymScore, 220);
          }
        }
      }
    }

    if (allCoreDirectAcrossFields || synonymScore > 0) {
      const legacyDirectBonus =
        coreTokens.length > 0 &&
        coreTokens.every((ct) => item.legacyTokens.some((lt) => lt === ct || lt.startsWith(ct)))
          ? item.legacyTokens[0] === coreTokens[0]
            ? 450
            : 280
          : 0;
      matches.push({
        item,
        tier: 2,
        subScore: Math.max(synonymScore, legacyDirectBonus, 150),
      });
      continue;
    }

    // Also handle queries that only contained strength+form (e.g. "650 tablet")
    if (coreTokens.length === 0 && (strengthTokens.length > 0 || formTokens.length > 0)) {
      matches.push({ item, tier: 2, subScore: 200 });
      continue;
    }

    // --- Tier 1: Fuzzy / Trigram typo tolerance ---
    let bestFuzzy = 0;
    for (const ct of coreTokens) {
      if (ct.length < 4) continue;
      const tokSim = bestTokenTrigramSimilarity(ct, [...item.nameTokens, ...item.legacyTokens]);
      if (tokSim > bestFuzzy) bestFuzzy = tokSim;
    }
    if (qNorm.length >= 4 && coreTokens.length <= 2) {
      const strSim = trigramSimilarity(qNorm, item.nameNorm);
      if (strSim > bestFuzzy) bestFuzzy = strSim;
    }

    // Also check direct substring match on normalized fields for partial tokens >= 3
    const hasSubstring =
      qNorm.length >= 3 &&
      coreTokens.every(
        (ct) =>
          item.nameNorm.includes(ct) ||
          item.legacyNorm.includes(ct) ||
          item.companyNorm.includes(ct)
      );

    if (hasSubstring || bestFuzzy >= 0.36) {
      matches.push({
        item,
        tier: 1,
        subScore: Math.round((hasSubstring ? Math.max(bestFuzzy, 0.5) : bestFuzzy) * 1000),
      });
    }
  }

  // Sort results
  if (sort === 'name_asc') {
    matches.sort((a, b) => a.item.raw.name.localeCompare(b.item.raw.name));
  } else if (sort === 'name_desc') {
    matches.sort((a, b) => b.item.raw.name.localeCompare(a.item.raw.name));
  } else {
    matches.sort((a, b) => {
      if (b.tier !== a.tier) return b.tier - a.tier;
      const aOos = a.item.raw.stock_status === 'out_of_stock' ? 1 : 0;
      const bOos = b.item.raw.stock_status === 'out_of_stock' ? 1 : 0;
      if (aOos !== bOos) return aOos - bOos;
      if (b.subScore !== a.subScore) return b.subScore - a.subScore;
      return a.item.raw.name.localeCompare(b.item.raw.name);
    });
  }

  return matches.map((m) => m.item.raw);
}
