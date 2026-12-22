import { cleanText } from './normalize';
import type { CleanedBuyer, CleanedProduct, Grade, ReviewItem } from './types';

function bigramsOrTrigrams(s: string, n = 3): Set<string> {
  const padded = `  ${s} `;
  const grams = new Set<string>();
  for (let i = 0; i <= padded.length - n; i++) {
    grams.add(padded.slice(i, i + n));
  }
  return grams;
}

export function trigramSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const ga = bigramsOrTrigrams(a, 3);
  const gb = bigramsOrTrigrams(b, 3);
  let intersection = 0;
  for (const g of ga) {
    if (gb.has(g)) intersection++;
  }
  return (2 * intersection) / (ga.size + gb.size);
}

export function tokenOverlapSimilarity(a: string, b: string): number {
  const ta = new Set(a.split(' ').filter(Boolean));
  const tb = new Set(b.split(' ').filter(Boolean));
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) {
    if (tb.has(t)) inter++;
  }
  // Containment helps when one name appends the city ("mahalaxmi medical agency ulhasnagar")
  const jaccard = inter / (ta.size + tb.size - inter);
  const containment = inter / Math.min(ta.size, tb.size);
  return Math.max(jaccard, containment * 0.9);
}

export function nameSimilarity(a: string, b: string): number {
  if (!a || !b) return 0;
  if (a === b) return 1;
  return Math.max(trigramSimilarity(a, b), tokenOverlapSimilarity(a, b));
}

function buyerCompleteness(b: CleanedBuyer): number {
  let score = 0;
  if (b.phone) score += 3;
  if (b.whatsapp) score += 2;
  if (b.address) score += 2;
  if (b.city) score += 2;
  if (b.area) score += 1;
  if (b.gstin) score += 2;
  if (b.drug_licence_no) score += 2;
  if (b.contact_person) score += 1;
  if (b.email) score += 1;
  if (b.grade) score += 1;
  if (b.active) score += 1;
  return score;
}

function resolveMostFrequentGrade(grades: (Grade | null)[]): {
  grade: Grade | null;
  conflict: boolean;
  allDistinct: Grade[];
} {
  const valid = grades.filter((g): g is Grade => g !== null);
  if (valid.length === 0) return { grade: null, conflict: false, allDistinct: [] };
  const counts = new Map<Grade, number>();
  for (const g of valid) {
    counts.set(g, (counts.get(g) || 0) + 1);
  }
  const distinct = Array.from(counts.keys());
  const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  return {
    grade: sorted[0][0],
    conflict: distinct.length > 1,
    allDistinct: distinct,
  };
}

export interface BuyerRowInput {
  buyer: CleanedBuyer;
  sourceFile: string;
  sheet: string;
  rowNumber: number;
}

export function dedupeBuyers(inputs: BuyerRowInput[]): {
  cleaned: CleanedBuyer[];
  reviewItems: ReviewItem[];
  mergedCount: number;
} {
  const clusters: { members: BuyerRowInput[] }[] = [];
  const reviewItems: ReviewItem[] = [];

  // Index by phone and normalized_name for fast lookup
  const byPhone = new Map<string, number[]>();
  const byExactName = new Map<string, number[]>();

  for (const item of inputs) {
    const { buyer } = item;
    let matchedClusterIdx: number | null = null;
    let matchReason = '';

    // 1. Check exact normalized_name
    const exactCandidates = byExactName.get(buyer.normalized_name) || [];
    for (const cIdx of exactCandidates) {
      const rep = clusters[cIdx].members[0].buyer;
      const samePhone = !buyer.phone || !rep.phone || buyer.phone === rep.phone;
      const sameCity = !buyer.city || !rep.city || buyer.city.toLowerCase() === rep.city.toLowerCase();
      if (samePhone && sameCity) {
        matchedClusterIdx = cIdx;
        matchReason = 'Exact normalized_name match';
        break;
      }
    }

    // 2. Check same phone + high name similarity
    if (matchedClusterIdx === null && buyer.phone) {
      const phoneCandidates = byPhone.get(buyer.phone) || [];
      for (const cIdx of phoneCandidates) {
        const rep = clusters[cIdx].members[0].buyer;
        const sim = nameSimilarity(buyer.normalized_name, rep.normalized_name);
        if (sim >= 0.55) {
          matchedClusterIdx = cIdx;
          matchReason = `Same phone (${buyer.phone}) and name similarity ${(sim * 100).toFixed(0)}%`;
          break;
        }
      }
    }

    // 3. Check high fuzzy name similarity in the same city
    if (matchedClusterIdx === null && buyer.city) {
      const cityLower = buyer.city.toLowerCase();
      for (let cIdx = 0; cIdx < clusters.length; cIdx++) {
        const rep = clusters[cIdx].members[0].buyer;
        if (rep.city && rep.city.toLowerCase() === cityLower) {
          const sim = trigramSimilarity(buyer.normalized_name, rep.normalized_name);
          const sameOrMissingPhone = !buyer.phone || !rep.phone || buyer.phone === rep.phone;
          if (sim >= 0.88 && sameOrMissingPhone) {
            matchedClusterIdx = cIdx;
            matchReason = `Fuzzy name similarity ${(sim * 100).toFixed(0)}% in same city (${buyer.city})`;
            break;
          }
        }
      }
    }

    if (matchedClusterIdx !== null) {
      clusters[matchedClusterIdx].members.push(item);
      const rep = clusters[matchedClusterIdx].members[0];
      reviewItems.push({
        source_file: item.sourceFile,
        sheet: item.sheet,
        row_number: item.rowNumber,
        entity_type: 'buyer',
        action: 'merged',
        reason: `${matchReason} -> merged into "${rep.buyer.name}"`,
        record_name: buyer.name,
        details: `code=${buyer.external_code || ''}, phone=${buyer.phone || ''}, city=${buyer.city || ''}`,
      });
    } else {
      const newIdx = clusters.length;
      clusters.push({ members: [item] });
      if (buyer.phone) {
        byPhone.set(buyer.phone, [...(byPhone.get(buyer.phone) || []), newIdx]);
      }
      if (buyer.normalized_name) {
        byExactName.set(buyer.normalized_name, [...(byExactName.get(buyer.normalized_name) || []), newIdx]);
      }
    }
  }

  // Flag distinct buyers sharing the same phone (sister branches/clinics) for admin awareness
  for (const [phone, cIdxs] of Array.from(byPhone.entries())) {
    if (cIdxs.length > 1) {
      const names = cIdxs.map((i: number) => clusters[i].members[0].buyer.name).join(' | ');
      const first = clusters[cIdxs[0]].members[0];
      reviewItems.push({
        source_file: first.sourceFile,
        sheet: first.sheet,
        row_number: first.rowNumber,
        entity_type: 'buyer',
        action: 'flagged',
        reason: `Shared phone ${phone} across ${cIdxs.length} distinct buyer names (kept separate; review if duplicate)`,
        record_name: first.buyer.name,
        details: names,
      });
    }
  }

  const cleaned: CleanedBuyer[] = [];
  let mergedCount = 0;

  for (const cluster of clusters) {
    if (cluster.members.length === 1) {
      cleaned.push(cluster.members[0].buyer);
      continue;
    }

    mergedCount += cluster.members.length - 1;
    // Sort by completeness descending
    const sorted = [...cluster.members].sort(
      (a, b) => buyerCompleteness(b.buyer) - buyerCompleteness(a.buyer)
    );
    const primary = { ...sorted[0].buyer };
    const sourceSet = new Set<string>(primary.source_files);

    const grades: (Grade | null)[] = sorted.map((m) => m.buyer.grade);
    const gradeRes = resolveMostFrequentGrade(grades);
    primary.grade = gradeRes.grade;

    if (gradeRes.conflict) {
      reviewItems.push({
        source_file: sorted[0].sourceFile,
        sheet: sorted[0].sheet,
        row_number: sorted[0].rowNumber,
        entity_type: 'buyer',
        action: 'flagged',
        reason: `Conflicting grades across merged records (${gradeRes.allDistinct.join(', ')}); kept most frequent "${gradeRes.grade}"`,
        record_name: primary.name,
        details: grades.map((g) => g || 'blank').join(', '),
      });
    }

    for (const m of sorted.slice(1)) {
      const b = m.buyer;
      for (const sf of b.source_files) sourceSet.add(sf);
      primary.external_code = primary.external_code || b.external_code;
      primary.contact_person = primary.contact_person || b.contact_person;
      primary.phone = primary.phone || b.phone;
      primary.whatsapp = primary.whatsapp || b.whatsapp;
      primary.email = primary.email || b.email;
      primary.address =
        primary.address && b.address
          ? primary.address.length >= b.address.length
            ? primary.address
            : b.address
          : primary.address || b.address;
      primary.area = primary.area || b.area;
      primary.city = primary.city || b.city;
      primary.gstin = primary.gstin || b.gstin;
      primary.drug_licence_no = primary.drug_licence_no || b.drug_licence_no;
      primary.grade_notes = primary.grade_notes || b.grade_notes;
      primary.active = primary.active || b.active;
    }

    primary.source_files = Array.from(sourceSet);
    cleaned.push(primary);
  }

  return { cleaned, reviewItems, mergedCount };
}

export interface ProductRowInput {
  product: CleanedProduct;
  sourceFile: string;
  sheet: string;
  rowNumber: number;
}

function productCompleteness(p: CleanedProduct): number {
  let score = 0;
  if (p.rate > 0) score += 3;
  if (p.mrp && p.mrp > 0) score += 2;
  if (p.company) score += 2;
  if (p.pack) score += 2;
  if (p.category) score += 1;
  if (p.hsn) score += 1;
  if (p.stock_status === 'in_stock') score += 2;
  else if (p.stock_status === 'limited') score += 1;
  return score;
}

export function dedupeProducts(inputs: ProductRowInput[]): {
  cleaned: CleanedProduct[];
  reviewItems: ReviewItem[];
  mergedCount: number;
} {
  const byKey = new Map<string, ProductRowInput[]>();
  const reviewItems: ReviewItem[] = [];

  for (const item of inputs) {
    const p = item.product;
    const key = [
      p.normalized_name,
      cleanText(p.company || '').toLowerCase(),
      cleanText(p.pack || '').toLowerCase(),
    ].join('|');

    const list = byKey.get(key) || [];
    list.push(item);
    byKey.set(key, list);
  }

  const cleaned: CleanedProduct[] = [];
  let mergedCount = 0;

  for (const [, group] of byKey.entries()) {
    if (group.length === 1) {
      cleaned.push(group[0].product);
      continue;
    }

    mergedCount += group.length - 1;
    const sorted = [...group].sort((a, b) => productCompleteness(b.product) - productCompleteness(a.product));
    const primary = { ...sorted[0].product };
    const sourceSet = new Set<string>(primary.source_files);

    for (const m of sorted.slice(1)) {
      const p = m.product;
      for (const sf of p.source_files) sourceSet.add(sf);
      primary.external_code = primary.external_code || p.external_code;
      primary.company = primary.company || p.company;
      primary.category = primary.category || p.category;
      primary.pack = primary.pack || p.pack;
      primary.hsn = primary.hsn || p.hsn;
      primary.mrp = primary.mrp || p.mrp;
      primary.rate = primary.rate > 0 ? primary.rate : p.rate;
      primary.gst_percent = primary.gst_percent > 0 ? primary.gst_percent : p.gst_percent;
      if (primary.stock_status === 'out_of_stock' && p.stock_status !== 'out_of_stock') {
        primary.stock_status = p.stock_status;
      }

      reviewItems.push({
        source_file: m.sourceFile,
        sheet: m.sheet,
        row_number: m.rowNumber,
        entity_type: 'product',
        action: 'merged',
        reason: `Duplicate product (same name, company, pack) -> merged into "${primary.name}"`,
        record_name: p.name,
        details: `code=${p.external_code || ''}, mrp=${p.mrp ?? ''}, rate=${p.rate}`,
      });
    }

    primary.source_files = Array.from(sourceSet);
    cleaned.push(primary);
  }

  return { cleaned, reviewItems, mergedCount };
}
