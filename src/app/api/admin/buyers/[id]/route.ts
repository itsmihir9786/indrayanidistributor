import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildNormalizedName,
  normalizeGstin,
  normalizePhones,
  sanitizeImportedText,
  toTitleCase,
} from '@/lib/clean';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const patchBuyerSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  type: z.enum(['medical', 'hospital', 'clinic', 'other']).optional(),
  grade: z.enum(['A', 'B', 'C', 'D', 'E', 'F']).nullable().optional(),
  grade_notes: z.string().trim().max(500).nullable().optional(),
  contact_person: z.string().trim().max(120).nullable().optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  whatsapp: z.string().trim().max(30).nullable().optional(),
  email: z.string().trim().email().nullable().or(z.literal('')).optional(),
  address: z.string().trim().max(300).nullable().optional(),
  area: z.string().trim().max(120).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  gstin: z.string().trim().max(25).nullable().optional(),
  drug_licence_no: z.string().trim().max(100).nullable().optional(),
  active: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = patchBuyerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid buyer update payload' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const update: Record<string, unknown> = {};

  if (d.name !== undefined) {
    const clean = toTitleCase(sanitizeImportedText(d.name));
    update.name = clean;
    update.normalized_name = buildNormalizedName(clean);
  }
  if (d.type !== undefined) update.type = d.type;
  if (d.grade !== undefined) update.grade = d.grade;
  if (d.grade_notes !== undefined) {
    update.grade_notes = d.grade_notes ? sanitizeImportedText(d.grade_notes) : null;
  }
  if (d.contact_person !== undefined) {
    update.contact_person = d.contact_person ? toTitleCase(sanitizeImportedText(d.contact_person)) : null;
  }
  if (d.phone !== undefined) {
    const p = d.phone ? normalizePhones([d.phone]) : { primary: null };
    update.phone = p.primary || (d.phone ? sanitizeImportedText(d.phone) : null);
  }
  if (d.whatsapp !== undefined) {
    const w = d.whatsapp ? normalizePhones([d.whatsapp]) : { primary: null };
    update.whatsapp = w.primary || (d.whatsapp ? sanitizeImportedText(d.whatsapp) : null);
  }
  if (d.email !== undefined) update.email = d.email ? d.email.toLowerCase() : null;
  if (d.address !== undefined) {
    update.address = d.address ? toTitleCase(sanitizeImportedText(d.address)) : null;
  }
  if (d.area !== undefined) update.area = d.area ? toTitleCase(sanitizeImportedText(d.area)) : null;
  if (d.city !== undefined) update.city = d.city ? toTitleCase(sanitizeImportedText(d.city)) : null;
  if (d.gstin !== undefined) update.gstin = d.gstin ? normalizeGstin(d.gstin) : null;
  if (d.drug_licence_no !== undefined) {
    update.drug_licence_no = d.drug_licence_no ? sanitizeImportedText(d.drug_licence_no) : null;
  }
  if (d.active !== undefined) update.active = d.active;

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('buyers')
    .update(update)
    .eq('id', id)
    .select('*')
    .single();

  if (error) return logAndSanitizeError('api/admin/buyers/[id]:patch', error, 'Unable to update buyer.');
  return NextResponse.json({ buyer: data });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { error } = await supabase.from('buyers').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      return NextResponse.json(
        { error: 'Cannot delete buyer with existing orders. Deactivate or merge instead.' },
        { status: 400 }
      );
    }
    return logAndSanitizeError('api/admin/buyers/[id]:delete', error, 'Unable to delete buyer.', 400);
  }
  return NextResponse.json({ ok: true });
}
