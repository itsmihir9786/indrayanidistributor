import { NextResponse } from 'next/server';
import { z } from 'zod';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import type { BuyerRow } from '@/lib/supabase/types';

const mergeSchema = z.object({
  primaryId: z.string().uuid(),
  duplicateIds: z.array(z.string().uuid()).min(1).max(20),
});

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = mergeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid merge payload' }, { status: 400 });
  }

  const { primaryId } = parsed.data;
  const dupIds = parsed.data.duplicateIds.filter((id) => id !== primaryId);
  if (dupIds.length === 0) {
    return NextResponse.json({ error: 'Select at least one duplicate buyer to merge' }, { status: 400 });
  }

  const supabase = createAdminClient();
  const { data: rows, error: fetchErr } = await supabase
    .from('buyers')
    .select('*')
    .in('id', [primaryId, ...dupIds]);

  if (fetchErr || !rows) {
    return logAndSanitizeError('api/admin/buyers/merge:fetch', fetchErr, 'Unable to load buyers for merge.');
  }

  const primary = rows.find((r) => r.id === primaryId) as BuyerRow | undefined;
  const duplicates = rows.filter((r) => r.id !== primaryId) as BuyerRow[];
  if (!primary || duplicates.length === 0) {
    return NextResponse.json({ error: 'Primary or duplicate buyer not found' }, { status: 404 });
  }

  // Merge missing fields onto primary
  const merged = { ...primary };
  const sourceSet = new Set<string>(primary.source_files || []);
  for (const dup of duplicates) {
    for (const sf of dup.source_files || []) sourceSet.add(sf);
    merged.grade = merged.grade || dup.grade;
    merged.grade_notes = merged.grade_notes || dup.grade_notes;
    merged.contact_person = merged.contact_person || dup.contact_person;
    merged.phone = merged.phone || dup.phone;
    merged.whatsapp = merged.whatsapp || dup.whatsapp;
    merged.email = merged.email || dup.email;
    merged.address = merged.address || dup.address;
    merged.area = merged.area || dup.area;
    merged.city = merged.city || dup.city;
    merged.gstin = merged.gstin || dup.gstin;
    merged.drug_licence_no = merged.drug_licence_no || dup.drug_licence_no;
  }

  // Re-point any orders or pending_registrations from duplicates to primary
  await supabase.from('orders').update({ buyer_id: primaryId }).in('buyer_id', dupIds);
  await supabase
    .from('pending_registrations')
    .update({ approved_buyer_id: primaryId })
    .in('approved_buyer_id', dupIds);

  const { data: updatedPrimary, error: updErr } = await supabase
    .from('buyers')
    .update({
      grade: merged.grade,
      grade_notes: merged.grade_notes,
      contact_person: merged.contact_person,
      phone: merged.phone,
      whatsapp: merged.whatsapp,
      email: merged.email,
      address: merged.address,
      area: merged.area,
      city: merged.city,
      gstin: merged.gstin,
      drug_licence_no: merged.drug_licence_no,
      source_files: Array.from(sourceSet),
    })
    .eq('id', primaryId)
    .select('*')
    .single();

  if (updErr) return logAndSanitizeError('api/admin/buyers/merge:update', updErr, 'Unable to merge buyer records.');

  const { error: delErr } = await supabase.from('buyers').delete().in('id', dupIds);
  if (delErr) return logAndSanitizeError('api/admin/buyers/merge:delete', delErr, 'Unable to finalize duplicate merge.');

  return NextResponse.json({ buyer: updatedPrimary, mergedCount: dupIds.length });
}
