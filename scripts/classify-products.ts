import dotenv from 'dotenv';
import * as fs from 'fs';
import * as path from 'path';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  classifyProduct,
  DEFAULT_CATEGORY_RULES,
  shouldPreserveManualCategory,
  type CategoryRuleDefinition,
} from '../src/lib/categories/classify';
import {
  ALL_CATEGORY_NAMES,
  CATEGORY_METADATA,
  UNCATEGORISED_CATEGORY,
  type AnyCategoryName,
} from '../src/lib/categories/constants';

dotenv.config({ path: path.join(process.cwd(), '.env.local') });
dotenv.config();

interface DbProduct {
  id: string;
  name: string;
  pack: string | null;
  company: string | null;
  category: string | null;
  legacy_category?: string | null;
  category_source?: string | null;
  category_confidence?: number | null;
}

async function fetchAllProducts(supabase: SupabaseClient): Promise<{
  rows: DbProduct[];
  hasNewColumns: boolean;
}> {
  const pageSize = 1000;
  let from = 0;
  const all: DbProduct[] = [];
  let hasNewColumns = true;

  while (true) {
    const { data, error } = await supabase
      .from('products')
      .select('id, name, pack, company, category, legacy_category, category_source, category_confidence')
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      if (/column .* does not exist/i.test(error.message)) {
        hasNewColumns = false;
        const fallback = await supabase
          .from('products')
          .select('id, name, pack, company, category')
          .order('id', { ascending: true })
          .range(from, from + pageSize - 1);
        if (fallback.error) {
          throw new Error(`Failed loading products: ${fallback.error.message}`);
        }
        const batch = (fallback.data || []) as DbProduct[];
        all.push(...batch);
        if (batch.length < pageSize) break;
        from += pageSize;
        continue;
      }
      throw new Error(`Failed loading products: ${error.message}`);
    }

    const batch = (data || []) as DbProduct[];
    all.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  return { rows: all, hasNewColumns };
}

async function loadRulesFromDb(supabase: SupabaseClient): Promise<{
  rules: CategoryRuleDefinition[];
  source: 'database' | 'default';
}> {
  const { data, error } = await supabase
    .from('category_rules')
    .select('id, pattern, match_type, field, category, priority, confidence, enabled, notes')
    .eq('enabled', true)
    .order('priority', { ascending: true });

  if (error || !data || data.length === 0) {
    return { rules: [...DEFAULT_CATEGORY_RULES], source: 'default' };
  }

  return {
    rules: data as CategoryRuleDefinition[],
    source: 'database',
  };
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has('--dry-run') || !args.has('--apply');
  const uncategorisedOnly = args.has('--uncategorised-only');

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    throw new Error('Missing Supabase URL or service role key.');
  }

  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { rows: products, hasNewColumns } = await fetchAllProducts(supabase);
  const { rules, source: rulesSource } = await loadRulesFromDb(supabase);

  const grouped = new Map<
    AnyCategoryName,
    {
      id: string;
      name: string;
      pack: string | null;
      legacy: string | null;
      category: AnyCategoryName;
      confidence: number;
      needsReview: boolean;
      reviewReason: string | null;
    }[]
  >();
  for (const c of ALL_CATEGORY_NAMES) grouped.set(c, []);

  let skippedManual = 0;
  let skippedNonUncat = 0;
  const updates: {
    id: string;
    category: AnyCategoryName;
    legacy_category: string | null;
    category_source: 'rule';
    category_confidence: number;
    category_review_reason: string | null;
  }[] = [];

  for (const p of products) {
    if (shouldPreserveManualCategory(p)) {
      skippedManual++;
      const existingCat = (ALL_CATEGORY_NAMES.includes(p.category as AnyCategoryName)
        ? p.category
        : UNCATEGORISED_CATEGORY) as AnyCategoryName;
      grouped.get(existingCat)?.push({
        id: p.id,
        name: p.name,
        pack: p.pack,
        legacy: p.legacy_category ?? p.category,
        category: existingCat,
        confidence: Number(p.category_confidence ?? 1),
        needsReview: false,
        reviewReason: 'Manual override preserved',
      });
      continue;
    }

    if (uncategorisedOnly && p.category && p.category !== UNCATEGORISED_CATEGORY) {
      skippedNonUncat++;
      continue;
    }

    const res = classifyProduct(p, rules);
    const legacy = p.legacy_category !== undefined && p.legacy_category !== null ? p.legacy_category : p.category;
    grouped.get(res.category)?.push({
      id: p.id,
      name: p.name,
      pack: p.pack,
      legacy,
      category: res.category,
      confidence: res.confidence,
      needsReview: res.needsReview,
      reviewReason: res.reviewReason,
    });

    updates.push({
      id: p.id,
      category: res.category,
      legacy_category: legacy,
      category_source: 'rule',
      category_confidence: res.confidence,
      category_review_reason: res.reviewReason,
    });
  }

  const lines: string[] = [];
  lines.push(`=== STAGE 1 CATEGORY CLASSIFICATION REPORT (${isDryRun ? 'DRY-RUN' : 'APPLY'}) ===`);
  lines.push(`Total products        : ${products.length}`);
  lines.push(`Rules source          : ${rulesSource} (${rules.length} enabled rules)`);
  lines.push(`Schema migrated       : ${hasNewColumns ? 'yes' : 'no (run 0005_categories_and_rules.sql before --apply)'}`);
  lines.push(`Manual preserved      : ${skippedManual}`);
  if (uncategorisedOnly) {
    lines.push(`Non-uncat skipped     : ${skippedNonUncat}`);
  }
  lines.push(`Products to classify  : ${updates.length}`);
  lines.push('');
  lines.push('--- COUNTS PER CATEGORY (1..18 + Uncategorised) ---');
  for (const meta of CATEGORY_METADATA) {
    const list = grouped.get(meta.name) || [];
    const flagged = list.filter((r) => r.needsReview).length;
    lines.push(
      `${String(meta.sortOrder).padStart(2, ' ')}. ${meta.name.padEnd(23)} : ${String(list.length).padStart(4, ' ')} (flagged for review: ${flagged})`
    );
  }
  const uncatList = grouped.get(UNCATEGORISED_CATEGORY) || [];
  lines.push(`--  ${UNCATEGORISED_CATEGORY.padEnd(23)} : ${String(uncatList.length).padStart(4, ' ')}`);

  lines.push('');
  lines.push('--- 20 SAMPLE PRODUCTS PER CATEGORY ---');
  for (const cat of ALL_CATEGORY_NAMES) {
    const list = grouped.get(cat) || [];
    lines.push(`\n[${cat}] (total=${list.length}, showing up to 20):`);
    for (const item of list.slice(0, 20)) {
      lines.push(
        `  - ${item.name} | pack=${item.pack || '-'} | legacy=${item.legacy || '-'} | conf=${item.confidence.toFixed(2)}${item.reviewReason ? ` | ${item.reviewReason}` : ''}`
      );
    }
  }

  const allScored = Array.from(grouped.values())
    .flat()
    .sort((a, b) => a.confidence - b.confidence || a.name.localeCompare(b.name));

  lines.push('');
  lines.push('--- 100 LOWEST-CONFIDENCE PRODUCTS ---');
  for (const item of allScored.slice(0, 100)) {
    lines.push(
      `  - [${item.confidence.toFixed(2)}] ${item.name} | pack=${item.pack || '-'} | -> ${item.category} | legacy=${item.legacy || '-'} | ${item.reviewReason || ''}`
    );
  }

  const reportText = lines.join('\n');
  const outDir = path.join(process.cwd(), 'data', 'output');
  fs.mkdirSync(outDir, { recursive: true });
  const reportPath = path.join(outDir, 'category-dry-run-report.txt');
  fs.writeFileSync(reportPath, reportText, 'utf8');

  console.log(reportText);
  console.log(`\nFull report written to: ${reportPath}`);

  if (isDryRun) {
    console.log('\nDRY-RUN complete. No database rows were modified. Pass --apply to write changes.');
    return;
  }

  if (!hasNewColumns) {
    throw new Error(
      'Database migration 0005_categories_and_rules.sql has not been applied yet (missing legacy_category/category_source/category_confidence columns). Run the migration in Supabase SQL Editor first.'
    );
  }

  console.log(`\nApplying ${updates.length} classification updates in batches...`);
  let applied = 0;
  const batchSize = 50;
  for (let i = 0; i < updates.length; i += batchSize) {
    const chunk = updates.slice(i, i + batchSize);
    await Promise.all(
      chunk.map(async (u) => {
        const { error } = await supabase
          .from('products')
          .update({
            category: u.category,
            legacy_category: u.legacy_category,
            category_source: u.category_source,
            category_confidence: u.category_confidence,
            category_review_reason: u.category_review_reason,
          })
          .eq('id', u.id)
          .neq('category_source', 'manual');
        if (error) {
          throw new Error(`Update failed for ${u.id}: ${error.message}`);
        }
      })
    );
    applied += chunk.length;
  }
  console.log(`Applied ${applied} updates successfully (manual categories preserved).`);
}

main().catch((err) => {
  console.error('Classification failed:', err instanceof Error ? err.message : err);
  process.exit(1);
});
