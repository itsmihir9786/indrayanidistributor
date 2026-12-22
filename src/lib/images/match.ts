import { buildNormalizedName, trigramSimilarity } from '@/lib/clean';

export const AUTO_MATCH_CONFIDENCE = 0.85;
export const AUTO_MATCH_GAP = 0.08;

export interface MatchableProduct {
  id: string;
  name: string;
  normalized_name?: string | null;
  company?: string | null;
  pack?: string | null;
  image_url?: string | null;
  image_source?: string | null;
}

export interface ProductMatchCandidate {
  productId: string;
  name: string;
  company: string | null;
  pack: string | null;
  score: number;
  hasExistingImage: boolean;
  isExistingManual: boolean;
}

export interface FilenameMatchResult {
  filename: string;
  cleanQuery: string;
  autoMatchedProductId: string | null;
  confidence: number;
  topCandidates: ProductMatchCandidate[];
}

const NOISE_WORDS = new Set([
  'img',
  'dsc',
  'pic',
  'photo',
  'image',
  'front',
  'back',
  'side',
  'pack',
  'box',
  'bottle',
  'strip',
  'whatsapp',
  'wa',
  'copy',
  'final',
  'edited',
  'new',
]);

const FORM_WORDS = new Set([
  'tab',
  'tabs',
  'tablet',
  'tablets',
  'cap',
  'caps',
  'capsule',
  'capsules',
  'syp',
  'syr',
  'syrup',
  'susp',
  'suspn',
  'inj',
  'amp',
  'vial',
  'cream',
  'oint',
  'gel',
  'lotion',
  'drops',
  'drop',
  'spray',
]);

export function normalizeImageFilenameToQuery(filename: string): string {
  const base = (filename.split(/[\\/]/).pop() || '').replace(/\.[^.]+$/, '');
  const norm = buildNormalizedName(base);
  const tokens = norm
    .split(/\s+/)
    .filter(
      (t) =>
        t &&
        !NOISE_WORDS.has(t) &&
        !/^20\d{6}$/.test(t) &&
        !/^\d{6,}$/.test(t)
    );
  return tokens.join(' ').trim() || norm;
}

function stripFormTokens(normalized: string): string {
  return normalized
    .split(/\s+/)
    .filter((t) => t && !FORM_WORDS.has(t))
    .join(' ')
    .trim();
}

function scoreProductMatch(cleanQuery: string, productNorm: string): number {
  if (!cleanQuery || !productNorm) return 0;

  if (cleanQuery === productNorm) return 1.0;

  const qCore = stripFormTokens(cleanQuery);
  const pCore = stripFormTokens(productNorm);
  if (qCore && pCore && qCore === pCore) return 0.94;

  const qTokens = cleanQuery.split(/\s+/).filter(Boolean);
  const pTokens = productNorm.split(/\s+/).filter(Boolean);
  const pTokenSet = new Set(pTokens);
  const qTokenSet = new Set(qTokens);

  let common = 0;
  for (const t of qTokenSet) {
    if (pTokenSet.has(t)) common++;
  }

  const queryCoverage = qTokenSet.size > 0 ? common / qTokenSet.size : 0;
  const productCoverage = pTokenSet.size > 0 ? common / pTokenSet.size : 0;

  // Starts with exact phrase followed by boundary (e.g. "dolo 650" vs "dolo 650 tab")
  if (productNorm.startsWith(`${cleanQuery} `)) {
    const extraTokens = Math.max(0, pTokens.length - qTokens.length);
    if (extraTokens <= 1 && FORM_WORDS.has(pTokens[pTokens.length - 1] || '')) {
      return 0.95;
    }
    return Math.max(0.84, 0.92 - extraTokens * 0.04);
  }

  if (cleanQuery.startsWith(`${productNorm} `)) {
    return 0.87;
  }

  const simFull = trigramSimilarity(cleanQuery, productNorm);
  const simCore = qCore && pCore ? trigramSimilarity(qCore, pCore) : 0;

  const blended =
    0.5 * queryCoverage +
    0.25 * productCoverage +
    0.25 * Math.max(simFull, simCore);

  return Number(Math.min(0.92, Math.max(0, blended)).toFixed(3));
}

export function matchFilenameToProducts(
  filename: string,
  products: readonly MatchableProduct[],
  limit = 5
): FilenameMatchResult {
  const cleanQuery = normalizeImageFilenameToQuery(filename);
  if (!cleanQuery) {
    return {
      filename,
      cleanQuery: '',
      autoMatchedProductId: null,
      confidence: 0,
      topCandidates: [],
    };
  }

  const scored: ProductMatchCandidate[] = [];
  for (const p of products) {
    const productNorm = p.normalized_name || buildNormalizedName(p.name);
    const score = scoreProductMatch(cleanQuery, productNorm);
    if (score >= 0.35) {
      scored.push({
        productId: p.id,
        name: p.name,
        company: p.company || null,
        pack: p.pack || null,
        score,
        hasExistingImage: Boolean(p.image_url),
        isExistingManual: Boolean(p.image_url && p.image_source === 'manual'),
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const topCandidates = scored.slice(0, limit);
  const best = topCandidates[0];
  const second = topCandidates[1];

  const isConfident =
    Boolean(best) &&
    best.score >= AUTO_MATCH_CONFIDENCE &&
    (!second || best.score >= 0.99 || best.score - second.score >= AUTO_MATCH_GAP);

  return {
    filename,
    cleanQuery,
    autoMatchedProductId: isConfident ? best.productId : null,
    confidence: best ? best.score : 0,
    topCandidates,
  };
}
