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

const createBuyerSchema = z.object({
  name: z.string().trim().min(2, 'Buyer name is required').max(200),
  type: z.enum(['medical', 'hospital', 'clinic', 'other']).default('medical'),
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
  active: z.boolean().default(true),
});

export async function GET(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim();
  const grade = searchParams.get('grade') || '';
  const type = searchParams.get('type') || '';
  const sortBy = searchParams.get('sort') || 'name';
  const page = Math.max(1, Number(searchParams.get('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(searchParams.get('pageSize') || 30)));

  const supabase = createAdminClient();
  let query = supabase.from('buyers').select('*', { count: 'exact' });

  if (sortBy === 'grade_asc') {
    query = query.order('grade', { ascending: true, nullsFirst: false }).order('name', { ascending: true });
  } else if (sortBy === 'grade_desc') {
    query = query.order('grade', { ascending: false, nullsFirst: false }).order('name', { ascending: true });
  } else {
    query = query.order('name', { ascending: true });
  }

  if (q) {
    const norm = buildNormalizedName(q);
    query = query.or(
      `normalized_name.ilike.%${norm}%,phone.ilike.%${q}%,city.ilike.%${q}%,area.ilike.%${q}%`
    );
  }
  if (grade === 'ungraded') {
    query = query.is('grade', null);
  } else if (grade) {
    query = query.eq('grade', grade);
  }
  if (type) query = query.eq('type', type);

  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.range(from, from + pageSize - 1);
  if (error) return logAndSanitizeError('api/admin/buyers:get', error, 'Unable to load buyers.');

  return NextResponse.json({
    buyers: data || [],
    totalCount: count || 0,
    page,
    pageSize,
  });
}

export async function POST(request: Request) {
  const admin = await getAuthenticatedAdmin();
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = await request.json().catch(() => null);
  const parsed = createBuyerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Invalid buyer payload' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const name = toTitleCase(sanitizeImportedText(d.name));
  const phoneParsed = d.phone ? normalizePhones([d.phone]) : { primary: null };
  const waParsed = d.whatsapp ? normalizePhones([d.whatsapp]) : { primary: null };

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('buyers')
    .insert({
      name,
      normalized_name: buildNormalizedName(name),
      type: d.type,
      grade: d.grade ?? null,
      grade_notes: d.grade_notes ? sanitizeImportedText(d.grade_notes) : null,
      contact_person: d.contact_person ? toTitleCase(sanitizeImportedText(d.contact_person)) : null,
      phone: phoneParsed.primary || (d.phone ? sanitizeImportedText(d.phone) : null),
      whatsapp: waParsed.primary || phoneParsed.primary || null,
      email: d.email ? d.email.toLowerCase() : null,
      address: d.address ? toTitleCase(sanitizeImportedText(d.address)) : null,
      area: d.area ? toTitleCase(sanitizeImportedText(d.area)) : null,
      city: d.city ? toTitleCase(sanitizeImportedText(d.city)) : null,
      gstin: d.gstin ? normalizeGstin(d.gstin) : null,
      drug_licence_no: d.drug_licence_no ? sanitizeImportedText(d.drug_licence_no) : null,
      active: d.active,
      source_files: ['admin_manual'],
    })
    .select('*')
    .single();

  if (error) return logAndSanitizeError('api/admin/buyers:post', error, 'Unable to create buyer.');
  return NextResponse.json({ buyer: data }, { status: 201 });
}
