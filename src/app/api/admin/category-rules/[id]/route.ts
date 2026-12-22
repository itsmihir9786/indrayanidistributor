import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ALL_CATEGORY_NAMES } from '@/lib/categories/constants';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const rulePatchSchema = z.object({
  pattern: z.string().trim().min(1).max(1500).optional(),
  match_type: z.enum(['keyword', 'regex']).optional(),
  field: z.enum(['name', 'pack', 'name_or_pack']).optional(),
  category: z.enum(ALL_CATEGORY_NAMES as unknown as [string, ...string[]]).optional(),
  priority: z.coerce.number().int().min(1).max(10000).optional(),
  confidence: z.coerce.number().min(0).max(1).optional(),
  enabled: z.boolean().optional(),
  notes: z.string().trim().max(300).nullable().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = rulePatchSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid rule update' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  if (d.pattern && (d.match_type === 'regex' || d.match_type === undefined)) {
    // Validate regex if match_type is regex (or fetch existing if omitted)
    if (d.match_type === 'regex') {
      try {
        new RegExp(d.pattern, 'i');
      } catch {
        return NextResponse.json({ error: 'Invalid regular expression syntax.' }, { status: 400 });
      }
    }
  }

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('category_rules')
    .update(d)
    .eq('id', id)
    .select('*')
    .single();

  if (error) {
    return logAndSanitizeError('api/admin/category-rules/[id]:patch', error, 'Unable to update rule.');
  }
  return NextResponse.json({ rule: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { error } = await supabase.from('category_rules').delete().eq('id', id);

  if (error) {
    return logAndSanitizeError('api/admin/category-rules/[id]:delete', error, 'Unable to delete rule.');
  }
  return NextResponse.json({ ok: true });
}
