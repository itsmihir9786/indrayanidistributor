import type { BuyerType, Grade, StockStatus } from './types';

const KEEP_UPPER_OR_MIXED = new Set([
  'PVT',
  'LTD',
  'LLP',
  'CO',
  'DR',
  'MR',
  'MRS',
  'MS',
  'M/S',
  'ICU',
  'ENT',
  'OPD',
  'IPD',
  'IV',
  'IM',
  'BP',
  'USP',
  'IP',
  'NX',
  'II',
  'III',
  'IV',
  'VI',
  'VII',
  'VIII',
  'IX',
  'XI',
  'XII',
  'GM',
  'MG',
  'ML',
  'KG',
  'LTR',
  'TAB',
  'CAP',
  'INJ',
  'SYP',
  'OINT',
  'SUSP',
  'SOL',
  'DROPS',
  'GEL',
  'CRM',
  'PWD',
  'XXL',
  'XL',
  'MD',
  'MS',
  'MBBS',
  'BHMS',
  'BAMS',
  'BDS',
  'BUMS',
  'DNB',
  'FCPS',
  'KVO',
  'J&J',
  'BD',
  '3M',
  'GSK',
  'PHC',
  'CHC',
  'ESI',
  'ESIC',
  'CGHS',
  'SS',
  'SK',
  'MIDC',
]);

const EXACT_TITLE_MAP: Record<string, string> = {
  PVT: 'Pvt',
  LTD: 'Ltd',
  DR: 'Dr',
  MR: 'Mr',
  MRS: 'Mrs',
  MS: 'Ms',
  'M/S': 'M/s',
  CO: 'Co',
  ST: 'St',
  RD: 'Rd',
  NGR: 'Ngr',
  OPP: 'Opp',
  NR: 'Nr',
  DIST: 'Dist',
  BLDG: 'Bldg',
  APT: 'Apt',
  SOC: 'Soc',
  FLR: 'Flr',
  NO: 'No',
  E: '(E)',
  W: '(W)',
};

const NOISE_WORDS = new Set(['m/s', 'ms', 'the', 'and', 'of', 'shri', 'shree']);

/**
 * Strip control characters, collapse whitespace, trim, and neutralize formula-like prefixes.
 */
export function cleanText(value: unknown): string {
  if (value === null || value === undefined) return '';
  const str = String(value)
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return str;
}

/**
 * Sanitize text imported into CSV/DB to prevent formula injection when opened in Excel.
 */
export function sanitizeImportedText(value: unknown): string {
  const s = cleanText(value);
  if (!s) return '';
  if (/^[=+\-@\t\r]/.test(s)) {
    // Allow negative numbers or valid +91 phone numbers
    if (/^[+-]\d+(\.\d+)?$/.test(s)) return s;
    return s.replace(/^[=+\-@\t\r]+/, '').trim();
  }
  return s;
}

/**
 * Smart title-case for Indian business/product names, preserving abbreviations like Pvt, Ltd, &, LLP, Dr.
 */
export function toTitleCase(input: string): string {
  const cleaned = cleanText(input);
  if (!cleaned) return '';

  // Insert space after punctuation when letters stick together in Marg exports (e.g. "MED.STORE" or "MEDICAL&GENERAL" or "Hospital(diva)")
  const spaced = cleaned
    .replace(/&/g, ' & ')
    .replace(/\(/g, ' (')
    .replace(/\.(?=[a-zA-Z])/g, '. ')
    .replace(/\s+/g, ' ')
    .trim();

  const words = spaced.split(' ');
  return words
    .map((word) => {
      if (!word) return '';
      if (word === '&') return '&';

      // Preserve parenthesized suffixes like (W), (E), (DOMBIVALI)
      const parenMatch = word.match(/^\(([^)]+)\)(.*)$/);
      if (parenMatch) {
        const inner = parenMatch[1].toUpperCase();
        if (inner === 'W' || inner === 'E' || inner === 'N' || inner === 'S' || inner === 'WEST' || inner === 'EAST') {
          return `(${inner.length === 1 ? inner : inner[0] + inner.slice(1).toLowerCase()})${parenMatch[2]}`;
        }
        return `(${toTitleCase(parenMatch[1])})${parenMatch[2]}`;
      }

      const stripped = word.replace(/[.,;:]+$/g, '');
      const trailing = word.slice(stripped.length);
      const upper = stripped.toUpperCase();

      if (EXACT_TITLE_MAP[upper] && upper !== 'E' && upper !== 'W') {
        return EXACT_TITLE_MAP[upper] + trailing;
      }
      if (KEEP_UPPER_OR_MIXED.has(upper)) {
        return upper + trailing;
      }
      // Keep alphanumeric codes like "100MG", "2.5ML", "500ML", "21G", "10S", "25S" tidy
      if (/^\d+(?:\.\d+)?[A-Z]+$/.test(upper)) {
        return upper + trailing;
      }
      // Handle hyphenated or slash tokens like "A/C" or "MEDICO-SURGICAL"
      if (stripped.includes('/') && !/^M\/S$/i.test(stripped)) {
        return (
          stripped
            .split('/')
            .map((part) => toTitleCase(part))
            .join('/') + trailing
        );
      }
      if (stripped.includes('-')) {
        return (
          stripped
            .split('-')
            .map((part) => toTitleCase(part))
            .join('-') + trailing
        );
      }

      const lower = stripped.toLowerCase();
      return lower.charAt(0).toUpperCase() + lower.slice(1) + trailing;
    })
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Build normalized_name for trigram + prefix search & deduplication:
 * lowercase, no punctuation, no common noise words like "m/s", "the", "&".
 * Note: preserves "shree"/"shri" and domain words ("medical", "hospital") so queries like
 * "shree med" match "Shree Medical & General Stores".
 */
export function buildNormalizedName(input: string): string {
  const s = cleanText(input).toLowerCase();
  if (!s) return '';

  const noPunct = s
    .replace(/\bm\s*\/\s*s\b/gi, ' ')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const tokens = noPunct
    .split(' ')
    .filter((t) => t.length > 0 && t !== 'the' && t !== 'and' && t !== 'of' && t !== 'ms');

  // Also remove standalone noise words if any remain
  return tokens.filter((t) => !NOISE_WORDS.has(t) || t === 'shree' || t === 'shri').join(' ');
}

export interface PhoneParseResult {
  primary: string | null;
  allValid: string[];
  droppedTokens: string[];
}

/**
 * Normalize Indian phone numbers to +91XXXXXXXXXX, handle multiple numbers in a single cell,
 * and drop invalid/incomplete numbers while reporting them.
 */
export function normalizePhones(rawInputs: (string | null | undefined)[]): PhoneParseResult {
  const validSet = new Set<string>();
  const dropped: string[] = [];

  for (const rawInput of rawInputs) {
    const cleaned = cleanText(rawInput);
    if (!cleaned) continue;

    // Split on common multi-number delimiters
    const chunks = cleaned
      .split(/[,;/|\n]+|\s+or\s+|\s+&\s+/i)
      .map((c) => c.trim())
      .filter(Boolean);

    for (const chunk of chunks) {
      // Extract digit runs if two 10-digit numbers are separated by spaces
      const spaceTokens = chunk.split(/\s+/).filter(Boolean);
      const candidates =
        spaceTokens.length > 1 && spaceTokens.every((t) => t.replace(/\D/g, '').length >= 10)
          ? spaceTokens
          : [chunk];

      for (const cand of candidates) {
        let digits = cand.replace(/\D/g, '');
        if (!digits) continue;

        // Strip +91 / 91 prefix
        if (digits.length === 12 && digits.startsWith('91')) {
          digits = digits.slice(2);
        } else if (digits.length === 13 && digits.startsWith('091')) {
          digits = digits.slice(3);
        } else if (digits.length === 11 && digits.startsWith('0')) {
          const withoutZero = digits.slice(1);
          if (/^[6-9]\d{9}$/.test(withoutZero)) {
            digits = withoutZero;
          }
        }

        // Valid Indian 10-digit mobile
        if (/^[6-9]\d{9}$/.test(digits)) {
          validSet.add(`+91${digits}`);
          continue;
        }

        // Handle concatenated 20-digit mobile numbers
        if (digits.length === 20 && /^[6-9]\d{9}[6-9]\d{9}$/.test(digits)) {
          validSet.add(`+91${digits.slice(0, 10)}`);
          validSet.add(`+91${digits.slice(10)}`);
          continue;
        }

        // Not a valid +91XXXXXXXXXX mobile (e.g. STD landline 02512444434, 7-digit 2301053, extension 134)
        dropped.push(cand);
      }
    }
  }

  const allValid = Array.from(validSet);
  return {
    primary: allValid[0] ?? null,
    allValid,
    droppedTokens: dropped,
  };
}

export interface GradeParseResult {
  grade: Grade | null;
  unmapped: string | null;
  guessed: boolean;
}

/**
 * Normalize buyer grade/rating to A/B/C/D/E/F.
 * Handles lowercase, "A+", "Grade A", "Class B", whitespace; logs anything it could not map.
 */
export function normalizeGrade(raw: unknown): GradeParseResult {
  const s = cleanText(raw);
  if (!s || s === '-' || s === '.' || /^na$/i.test(s) || /^n\/a$/i.test(s) || /^none$/i.test(s) || /^null$/i.test(s)) {
    return { grade: null, unmapped: null, guessed: false };
  }

  const upper = s.toUpperCase().replace(/\s+/g, ' ').trim();

  // Direct A-F
  if (/^[A-F]$/.test(upper)) {
    return { grade: upper as Grade, unmapped: null, guessed: false };
  }

  // "A+", "A-", "B+", "C-" -> base letter (flagged as guessed since modifier stripped)
  const modMatch = upper.match(/^([A-F])[+-]+$/);
  if (modMatch) {
    return { grade: modMatch[1] as Grade, unmapped: null, guessed: true };
  }

  // "GRADE A", "RATING B", "CLASS C", "CATEGORY D", "CAT E", "GR A", "GRADE-A", "GRADE: A+"
  const prefixMatch = upper.match(/^(?:GRADE|RATING|CLASS|CATEGORY|CAT|GR|TIER)[\s:\-_.]*([A-F])([+-])?$/);
  if (prefixMatch) {
    return {
      grade: prefixMatch[1] as Grade,
      unmapped: null,
      guessed: Boolean(prefixMatch[2]),
    };
  }

  // Suffix like "A GRADE"
  const suffixMatch = upper.match(/^([A-F])[\s\-_]*(?:GRADE|CLASS|TIER)$/);
  if (suffixMatch) {
    return { grade: suffixMatch[1] as Grade, unmapped: null, guessed: false };
  }

  // Unmapped value (e.g. Marg PRICE codes "M"/"P", numbers, typos)
  return { grade: null, unmapped: s, guessed: false };
}

/**
 * Normalize price strings (strips ₹, Rs, commas, text) to non-negative number or null.
 */
export function normalizePrice(raw: unknown): number | null {
  if (typeof raw === 'number') {
    return Number.isFinite(raw) && raw >= 0 ? Math.round(raw * 100) / 100 : null;
  }
  const s = cleanText(raw);
  if (!s) return null;
  const cleaned = s
    .replace(/[₹$]/g, '')
    .replace(/\b(?:rs|inr|mrp|rate)\.?(?=\s|\d|$)/gi, '')
    .replace(/,/g, '')
    .trim();
  const match = cleaned.match(/^([0-9]+(?:\.[0-9]+)?)/);
  if (!match) return null;
  const num = Number.parseFloat(match[1]);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.round(num * 100) / 100;
}

/**
 * Normalize GST percentage (0, 5, 12, 18, 28, or valid numeric percent).
 */
export function normalizeGstPercent(raw: unknown): number {
  const s = cleanText(raw).replace(/%/g, '').trim();
  if (!s) return 0;
  const num = Number.parseFloat(s);
  if (!Number.isFinite(num) || num < 0 || num > 100) return 0;
  return Math.round(num * 100) / 100;
}

/**
 * Infer buyer type from name, address, and Marg reference/designation fields.
 */
export function inferBuyerType(
  name: string,
  address = '',
  ref = '',
  designation = '',
  explicitType = ''
): { type: BuyerType; guessed: boolean } {
  const exp = cleanText(explicitType).toLowerCase();
  if (exp === 'medical' || exp === 'hospital' || exp === 'clinic' || exp === 'other') {
    return { type: exp, guessed: false };
  }

  const combined = `${name} ${address} ${ref} ${designation}`.toLowerCase();

  if (
    /\b(hospital|hospitals|nursing\s*home|multispecialit|multispecialist|criticare|polyclinic|maternity|netralaya|eye\s*care|heart\s*institute|health\s*care|healthcare|trauma\s*cent|orthocare|surgical\s*cent)\b/i.test(
      combined
    )
  ) {
    return { type: 'hospital', guessed: true };
  }

  if (
    /\b(clinic|clinics|doctor|mbbs|bhms|bams|bums|bds|fcps|dental|pathology|diagnostic|diagnostics|laboratory|lab|dispensary|poly\s*clinic)\b/i.test(
      combined
    ) ||
    /^(dr\.?\s+)/i.test(name.trim()) ||
    /\bdr\.?\b/i.test(ref)
  ) {
    return { type: 'clinic', guessed: true };
  }

  if (
    /\b(medical|medicals|chemist|chemists|druggist|druggists|pharmacy|pharma|medico|medicos|apothecary|general\s*store|stores|agency|agencies|enterprise|enterprises|distributor|distributors|surgical|surgicals|traders)\b/i.test(
      combined
    )
  ) {
    return { type: 'medical', guessed: true };
  }

  return { type: 'other', guessed: true };
}

/**
 * Map numeric stock balance to StockStatus.
 */
export function inferStockStatus(balanceRaw: unknown): StockStatus {
  const bal = normalizePrice(balanceRaw);
  if (bal === null || bal <= 0) return 'out_of_stock';
  if (bal <= 5) return 'limited';
  return 'in_stock';
}

/**
 * Clean Indian GSTIN (15 chars alphanumeric).
 */
export function normalizeGstin(raw: unknown): string | null {
  const s = cleanText(raw).toUpperCase().replace(/\s+/g, '');
  if (!s) return null;
  if (/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]Z[0-9A-Z]$/.test(s)) {
    return s;
  }
  return s.length >= 10 ? s : null;
}

/**
 * Check if a row looks like a header repeat, total/summary, or junk row.
 */
export function isJunkOrSummaryRow(cells: string[]): boolean {
  const nonEmpty = cells.map((c) => cleanText(c)).filter(Boolean);
  if (nonEmpty.length === 0) return true;
  const joined = nonEmpty.join(' ').toUpperCase();
  if (/^(GRAND\s+)?TOTAL\b/.test(joined) || /^SUB\s*-?\s*TOTAL\b/.test(joined)) return true;
  if (/^PAGE\s+\d+/.test(joined) || /^CONTINUED\b/.test(joined)) return true;
  if (/^[-=_*.\s]+$/.test(joined)) return true;
  if (/^Z{4,}$/.test(joined)) return true;
  return false;
}
