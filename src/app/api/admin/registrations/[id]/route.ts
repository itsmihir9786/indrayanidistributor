import { NextResponse } from 'next/server';
import { z } from 'zod';
import { buildNormalizedName } from '@/lib/clean';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';

const decisionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  grade: z.enum(['A', 'B', 'C', 'D', 'E', 'F']).nullable().optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = decisionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid decision payload' }, { status: 400 });
  }

  const { id } = await context.params;
  const supabase = createAdminClient();
  const { data: reg, error: fetchErr } = await supabase
    .from('pending_registrations')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  if (fetchErr || !reg) {
    return NextResponse.json({ error: 'Registration request not found' }, { status: 404 });
  }
  if (reg.status !== 'pending') {
    return NextResponse.json({ error: 'Registration request already reviewed' }, { status: 400 });
  }

  if (parsed.data.action === 'reject') {
    const { data, error } = await supabase
      .from('pending_registrations')
      .update({
        status: 'rejected',
        reviewed_by: admin.id,
        reviewed_at: new Date().toISOString(),
      })
      .eq('id', id)
      .select('*')
      .single();

    if (error) return logAndSanitizeError('api/admin/registrations/[id]:reject', error, 'Unable to reject registration.');
    return NextResponse.json({ registration: data });
  }

  // Approve -> insert active buyer & link
  const { data: buyer, error: buyerErr } = await supabase
    .from('buyers')
    .insert({
      name: reg.name,
      normalized_name: buildNormalizedName(reg.name),
      type: reg.type,
      grade: parsed.data.grade ?? null,
      contact_person: reg.contact_person,
      phone: reg.phone,
      whatsapp: reg.whatsapp || reg.phone,
      email: reg.email,
      address: reg.address,
      area: reg.area,
      city: reg.city,
      gstin: reg.gstin,
      drug_licence_no: reg.drug_licence_no,
      active: true,
      source_files: ['registration_request'],
    })
    .select('*')
    .single();

  if (buyerErr || !buyer) {
    return logAndSanitizeError('api/admin/registrations/[id]:create-buyer', buyerErr, 'Unable to approve registration.');
  }

  const { data: updatedReg, error: updErr } = await supabase
    .from('pending_registrations')
    .update({
      status: 'approved',
      approved_buyer_id: buyer.id,
      reviewed_by: admin.id,
      reviewed_at: new Date().toISOString(),
    })
    .eq('id', id)
    .select('*')
    .single();

  if (updErr) return logAndSanitizeError('api/admin/registrations/[id]:update-reg', updErr, 'Unable to finalize registration approval.');
  return NextResponse.json({ registration: updatedReg, buyer });
}
