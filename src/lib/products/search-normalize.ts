export const FORM_TOKEN_MAP: Record<string, string> = {
  tab: 'tablet',
  tabs: 'tablet',
  tablet: 'tablet',
  tablets: 'tablet',
  cap: 'capsule',
  caps: 'capsule',
  capsule: 'capsule',
  capsules: 'capsule',
  syp: 'syrup',
  syrup: 'syrup',
  syrups: 'syrup',
  susp: 'syrup',
  suspn: 'syrup',
  suspension: 'syrup',
  inj: 'injection',
  injection: 'injection',
  injections: 'injection',
  drp: 'drops',
  drop: 'drops',
  drops: 'drops',
  syrg: 'syringe',
  syringe: 'syringe',
  syringes: 'syringe',
};

export const FORM_TOKENS = new Set(['tablet', 'capsule', 'syrup', 'injection', 'drops', 'syringe']);

/**
 * Normalizes product names, composition text, and user search queries:
 * - lowercases & strips punctuation (`-`, `/`, `+`, `.`, `(`, `)`, etc.)
 * - makes `500mg`, `500 mg`, and `500` equivalent (`500`)
 * - collapses spaces in `100 ml` -> `100ml`, `30 gm` -> `30gm`, `25 mcg` -> `25mcg`
 * - expands TAB/TABS/TABLET -> tablet, CAP/CAPS -> capsule, SYP/SYRUP -> syrup, INJ/INJECTION -> injection
 */
export function normalizeSearchText(raw: string | null | undefined): string {
  if (!raw) return '';

  let s = raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Replace punctuation with spaces cleanly
  s = s.replace(/[^a-z0-9\s]/g, ' ');

  // Treat "500mg" and "500 mg" as "500"
  s = s.replace(/\b(\d+)\s*mg\b/g, '$1');

  // Keep "p-500" / "p 500" searchable as both "p 500" and "p500" via token processing later;
  // collapse space on ml/gm/g/mcg/iu units so "100 ml" and "100ml" match cleanly.
  s = s.replace(/\b(\d+)\s*(ml|gm|mcg|iu)\b/g, '$1$2');

  const rawTokens = s.trim().split(/\s+/).filter(Boolean);
  const mapped: string[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    let tok = rawTokens[i];

    // Handle merged dosage + form tokens like "15tab", "500tab", "60ml"
    const mergedFormMatch = tok.match(/^(\d+)(tabs?|tablets?|caps?|capsules?|syp|syrup|inj|injection)$/);
    if (mergedFormMatch) {
      mapped.push(mergedFormMatch[1]);
      tok = FORM_TOKEN_MAP[mergedFormMatch[2]] || mergedFormMatch[2];
    } else {
      tok = FORM_TOKEN_MAP[tok] || tok;
    }

    // Handle "p 500" -> keep "p" + "500" and also inject "p500" when appropriate in token list?
    // Keeping "p" and "500" separate works symmetrically when synonym "p 500" & "p500" are indexed.
    mapped.push(tok);
  }

  return mapped.join(' ');
}

export function extractTokens(normalizedText: string): string[] {
  if (!normalizedText) return [];
  return normalizedText.split(/\s+/).filter(Boolean);
}

/**
 * Splits normalized query tokens into:
 * - formTokens: dosage forms (`tablet`, `syrup`, `injection`, ...)
 * - strengthTokens: numeric doses (`500`, `650`, `100ml`, ...)
 * - coreTokens: medicine/salt/brand/company words (`paracetamol`, `dolo`, `cipla`, ...)
 */
export function partitionQueryTokens(tokens: string[]): {
  coreTokens: string[];
  strengthTokens: string[];
  formTokens: string[];
} {
  const coreTokens: string[] = [];
  const strengthTokens: string[] = [];
  const formTokens: string[] = [];

  for (const tok of tokens) {
    if (FORM_TOKENS.has(tok)) {
      formTokens.push(tok);
    } else if (/^\d+(?:ml|gm|mcg|iu)?$/.test(tok)) {
      strengthTokens.push(tok);
    } else {
      coreTokens.push(tok);
    }
  }

  return { coreTokens, strengthTokens, formTokens };
}

function buildTrigrams(str: string): Set<string> {
  const padded = `  ${str} `;
  const set = new Set<string>();
  if (padded.length < 3) return set;
  for (let i = 0; i <= padded.length - 3; i++) {
    set.add(padded.slice(i, i + 3));
  }
  return set;
}

/**
 * pg_trgm-style Dice/Jaccard trigram similarity in [0, 1].
 */
export function trigramSimilarity(aRaw: string, bRaw: string): number {
  const a = aRaw.trim().toLowerCase();
  const b = bRaw.trim().toLowerCase();
  if (!a || !b) return 0;
  if (a === b) return 1;

  const tgA = buildTrigrams(a);
  const tgB = buildTrigrams(b);
  if (tgA.size === 0 || tgB.size === 0) return 0;

  let overlap = 0;
  for (const tri of Array.from(tgA)) {
    if (tgB.has(tri)) overlap++;
  }

  const union = tgA.size + tgB.size - overlap;
  return union === 0 ? 0 : overlap / union;
}

/**
 * Best token-to-token or full-string trigram similarity (handles typos in single words
 * like "parcetamol" vs "paracetamol tablet" without penalizing for extra tokens).
 */
export function bestTokenTrigramSimilarity(queryToken: string, candidateTokens: string[]): number {
  if (!queryToken || queryToken.length < 3 || candidateTokens.length === 0) return 0;
  let best = 0;
  for (const cand of candidateTokens) {
    if (cand.length < 3) continue;
    // Fast skip when length difference is too large
    if (Math.abs(cand.length - queryToken.length) > 4) continue;
    const sim = trigramSimilarity(queryToken, cand);
    if (sim > best) best = sim;
  }
  return best;
}
