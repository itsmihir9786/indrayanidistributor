import { NextResponse } from 'next/server';
import { z } from 'zod';
import { DEFAULT_CATEGORY_RULES } from '@/lib/categories/classify';
import { ALL_CATEGORY_NAMES, CATEGORY_METADATA, UNCATEGORISED_CATEGORY } from '@/lib/categories/constants';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const ruleCreateSchema = z.object({
  pattern: z.string().trim().min(1, 'Pattern is required').max(1500),
  match_type: z.enum(['keyword', 'regex']).default('keyword'),
  field: z.enum(['name', 'pack', 'name_or_pack']).default('name'),
  category: z.enum(ALL_CATEGORY_NAMES as unknown as [string, ...string[]]),
  priority: z.coerce.number().int().min(1).max(10000).default(50),
  confidence: z.coerce.number().min(0).max(1).default(0.9),
  enabled: z.boolean().default(true),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function GET() {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const supabase = createAdminClient();
  const rulesPromise = supabase
    .from('category_rules')
    .select('*')
    .order('priority', { ascending: true })
    .order('created_at', { ascending: true });

  const countsByCategory = new Map<string, number>();
  let from = 0;
  const pageSize = 1000;
  while (true) {
    const { data: prodBatch, error: prodErr } = await supabase
      .from('products')
      .select('category')
      .order('id', { ascending: true })
      .range(from, from + pageSize - 1);
    if (prodErr || !prodBatch) break;
    for (const row of prodBatch) {
      const cat = String(row.category || UNCATEGORISED_CATEGORY);
      countsByCategory.set(cat, (countsByCategory.get(cat) || 0) + 1);
    }
    if (prodBatch.length < pageSize) break;
    from += pageSize;
  }

  const rulesRes = await rulesPromise;

  const categoryCounts = [
    ...CATEGORY_METADATA.map((c) => ({
      name: c.name,
      sortOrder: c.sortOrder,
      isHidden: false,
      count: countsByCategory.get(c.name) || 0,
    })),
    {
      name: UNCATEGORISED_CATEGORY,
      sortOrder: 99,
      isHidden: true,
      count: countsByCategory.get(UNCATEGORISED_CATEGORY) || 0,
    },
  ];

  if (rulesRes.error) {
    if (
      rulesRes.error.code === '42P01' ||
      rulesRes.error.code === 'PGRST205' ||
      /does not exist|Could not find the table/i.test(rulesRes.error.message)
    ) {
      return NextResponse.json({
        tableReady: false,
        rules: DEFAULT_CATEGORY_RULES.map((r, idx) => ({
          id: `default-${idx + 1}`,
          ...r,
          confidence: r.confidence ?? 0.9,
          notes: r.notes ?? null,
        })),
        categoryCounts,
      });
    }
    return logAndSanitizeError(
      'api/admin/category-rules:get',
      rulesRes.error,
      'Unable to load category rules.'
    );
  }

  return NextResponse.json({
    tableReady: true,
    rules: rulesRes.data || [],
    categoryCounts,
  });
}

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = ruleCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid rule payload' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.match_type === 'regex') {
    try {
      new RegExp(d.pattern, 'i');
    } catch {
      return NextResponse.json({ error: 'Invalid regular expression syntax.' }, { status: 400 });
    }
  }

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('category_rules')
    .insert({
      pattern: d.pattern,
      match_type: d.match_type,
      field: d.field,
      category: d.category,
      priority: d.priority,
      confidence: d.confidence,
      enabled: d.enabled,
      notes: d.notes || null,
    })
    .select('*')
    .single();

  if (error) {
    return logAndSanitizeError(
      'api/admin/category-rules:post',
      error,
      'Unable to create category rule. Ensure migration 0005 has been applied.'
    );
  }

  return NextResponse.json({ rule: data }, { status: 201 });
}
