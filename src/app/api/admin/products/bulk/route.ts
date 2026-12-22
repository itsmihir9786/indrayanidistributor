import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ALL_CATEGORY_NAMES } from '@/lib/categories/constants';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const bulkSchema = z
  .object({
    ids: z.array(z.string().uuid()).min(1).max(500),
    active: z.boolean().optional(),
    category: z
      .enum(ALL_CATEGORY_NAMES as unknown as [string, ...string[]])
      .optional(),
  })
  .refine((d) => d.active !== undefined || d.category !== undefined, {
    message: 'Provide active or category to update.',
  });

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid bulk update payload' },
      { status: 400 }
    );
  }

  const baseUpdate: Record<string, unknown> = {};
  const extendedUpdate: Record<string, unknown> = {};
  if (parsed.data.active !== undefined) {
    baseUpdate.active = parsed.data.active;
  }
  if (parsed.data.category !== undefined) {
    baseUpdate.category = parsed.data.category;
    extendedUpdate.category_source = 'manual';
    extendedUpdate.category_confidence = 1;
    extendedUpdate.category_review_reason = null;
  }

  const supabase = createAdminClient();
  let res = await supabase
    .from('products')
    .update({ ...baseUpdate, ...extendedUpdate })
    .in('id', parsed.data.ids);

  if (res.error && /column .* does not exist/i.test(res.error.message)) {
    res = await supabase.from('products').update(baseUpdate).in('id', parsed.data.ids);
  }

  if (res.error) {
    return logAndSanitizeError('api/admin/products/bulk', res.error, 'Unable to update selected products.');
  }
  return NextResponse.json({ ok: true, count: parsed.data.ids.length });
}
