import { NextResponse } from 'next/server';
import {
  classifyProduct,
  DEFAULT_CATEGORY_RULES,
  shouldPreserveManualCategory,
  type CategoryRuleDefinition,
} from '@/lib/categories/classify';
import { UNCATEGORISED_CATEGORY } from '@/lib/categories/constants';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

export async function POST() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const supabase = createAdminClient();

    // Load enabled rules from DB (fallback to defaults if table is empty)
    const { data: ruleRows, error: ruleErr } = await supabase
      .from('category_rules')
      .select('id, pattern, match_type, field, category, priority, confidence, enabled, notes')
      .eq('enabled', true)
      .order('priority', { ascending: true });

    if (ruleErr) {
      return logAndSanitizeError(
        'api/admin/category-rules/rerun:rules',
        ruleErr,
        'Category rules table is not ready yet. Run migration 0005 first.'
      );
    }

    const rules: CategoryRuleDefinition[] =
      ruleRows && ruleRows.length > 0
        ? (ruleRows as CategoryRuleDefinition[])
        : [...DEFAULT_CATEGORY_RULES];

    // Fetch uncategorised (and non-manual) products only
    const { data: candidates, error: prodErr } = await supabase
      .from('products')
      .select('id, name, pack, company, category, legacy_category, category_source')
      .neq('category_source', 'manual')
      .or(`category.eq.${UNCATEGORISED_CATEGORY},category.is.null`)
      .limit(5000);

    if (prodErr) {
      return logAndSanitizeError(
        'api/admin/category-rules/rerun:products',
        prodErr,
        'Unable to load uncategorised products.'
      );
    }

    const rows = (candidates || []) as {
      id: string;
      name: string;
      pack: string | null;
      company: string | null;
      category: string | null;
      legacy_category: string | null;
      category_source: string | null;
    }[];

    let updated = 0;
    let stillUncategorised = 0;

    const batchSize = 40;
    for (let i = 0; i < rows.length; i += batchSize) {
      const chunk = rows.slice(i, i + batchSize);
      await Promise.all(
        chunk.map(async (p) => {
          if (shouldPreserveManualCategory(p)) return;
          const res = classifyProduct(p, rules);
          if (res.category === UNCATEGORISED_CATEGORY) {
            stillUncategorised++;
          } else {
            updated++;
          }

          await supabase
            .from('products')
            .update({
              category: res.category,
              category_source: 'rule',
              category_confidence: res.confidence,
              category_review_reason: res.reviewReason,
            })
            .eq('id', p.id)
            .neq('category_source', 'manual');
        })
      );
    }

    return NextResponse.json({
      ok: true,
      scanned: rows.length,
      updated,
      stillUncategorised,
    });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/category-rules/rerun',
      err,
      'Unable to re-run category rules right now.'
    );
  }
}
