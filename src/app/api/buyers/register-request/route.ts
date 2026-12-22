import { NextResponse } from 'next/server';
import { z } from 'zod';
import { normalizeGstin, normalizePhones, sanitizeImportedText, toTitleCase } from '@/lib/clean';
import { isSupabaseConfigured } from '@/lib/env';
import { getLocalStore } from '@/lib/local-store';
import { notifyAdminRegistrationRequest } from '@/lib/notify';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { createAdminClient } from '@/lib/supabase/admin';

const registerRequestSchema = z.object({
  name: z.string().trim().min(2, 'Shop / Hospital / Clinic name is required').max(150),
  type: z.enum(['medical', 'hospital', 'clinic', 'other']).default('medical'),
  contact_person: z.string().trim().max(100).optional().default(''),
  phone: z.string().trim().min(10, 'Valid 10-digit Indian mobile number is required').max(25),
  whatsapp: z.string().trim().max(25).optional().default(''),
  email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().default(''),
  area: z.string().trim().max(100).optional().default(''),
  city: z.string().trim().min(2, 'City is required').max(80),
  gstin: z.string().trim().max(20).optional().default(''),
  drug_licence_no: z.string().trim().max(100).optional().default(''),
  notes: z.string().trim().max(400).optional().default(''),
});

export async function POST(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`buyer-register:${ip}`, 10, 60 * 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many registration requests. Please try again later.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const body = await request.json().catch(() => null);
  const parsed = registerRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'Please check the form fields' },
      { status: 400 }
    );
  }

  const d = parsed.data;
  const phoneRes = normalizePhones([d.phone]);
  if (!phoneRes.primary) {
    return NextResponse.json(
      { error: 'Please enter a valid 10-digit Indian mobile number (starting with 6-9).' },
      { status: 400 }
    );
  }

  const waRes = d.whatsapp ? normalizePhones([d.whatsapp]) : { primary: null };

  try {
    const cleanName = toTitleCase(sanitizeImportedText(d.name));
    const cleanCity = toTitleCase(sanitizeImportedText(d.city));
    const cleanArea = d.area ? toTitleCase(sanitizeImportedText(d.area)) : null;
    const cleanContact = d.contact_person ? toTitleCase(sanitizeImportedText(d.contact_person)) : null;
    const cleanNotes = d.notes ? sanitizeImportedText(d.notes) : null;

    if (!isSupabaseConfigured()) {
      getLocalStore().registrations.unshift({
        id: crypto.randomUUID(),
        name: cleanName,
        type: d.type,
        phone: phoneRes.primary,
        city: cleanCity,
        created_at: new Date().toISOString(),
      });
      try {
        await notifyAdminRegistrationRequest({
          name: cleanName,
          type: d.type,
          contactPerson: cleanContact,
          phone: phoneRes.primary,
          area: cleanArea,
          city: cleanCity,
          notes: cleanNotes,
        });
      } catch {
        // Notification failures never fail registration
      }
      return NextResponse.json({ success: true }, { status: 201 });
    }

    const supabase = createAdminClient();
    const { error } = await supabase.from('pending_registrations').insert({
      name: cleanName,
      type: d.type,
      contact_person: cleanContact,
      phone: phoneRes.primary,
      whatsapp: waRes.primary || phoneRes.primary,
      email: d.email ? d.email.toLowerCase() : null,
      address: d.address ? toTitleCase(sanitizeImportedText(d.address)) : null,
      area: cleanArea,
      city: cleanCity,
      gstin: d.gstin ? normalizeGstin(d.gstin) : null,
      drug_licence_no: d.drug_licence_no ? sanitizeImportedText(d.drug_licence_no) : null,
      notes: cleanNotes,
      status: 'pending',
    });

    if (error) {
      return logAndSanitizeError(
        'api/buyers/register-request:insert',
        error,
        'Unable to submit registration request right now.'
      );
    }

    try {
      await notifyAdminRegistrationRequest({
        name: cleanName,
        type: d.type,
        contactPerson: cleanContact,
        phone: phoneRes.primary,
        area: cleanArea,
        city: cleanCity,
        notes: cleanNotes,
      });
    } catch {
      // Notification failures never fail registration
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (err) {
    return logAndSanitizeError(
      'api/buyers/register-request',
      err,
      'Unable to submit registration request right now.'
    );
  }
}
