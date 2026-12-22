import { NextResponse } from 'next/server';
import { z } from 'zod';
import { sendTestWhatsApp } from '@/lib/notify';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { isValidIndianMobile } from '@/lib/settings/validation';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

const bodySchema = z
  .object({
    adminWhatsappOverride: z
      .string()
      .trim()
      .max(40)
      .refine((v) => !v || isValidIndianMobile(v), 'Enter a valid 10-digit Indian mobile number')
      .optional()
      .or(z.literal('')),
  })
  .optional();

export async function POST(request: Request) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const rawBody = await request.json().catch(() => ({}));
    const parsed = bodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Enter a valid WhatsApp mobile number.' },
        { status: 400 }
      );
    }

    const result = await sendTestWhatsApp({
      overrideWhatsapp: parsed.data?.adminWhatsappOverride || undefined,
    });

    if (!result.ok) {
      return NextResponse.json(
        { error: result.error, referenceCode: result.referenceCode },
        { status: result.status }
      );
    }

    return NextResponse.json({
      ok: true,
      maskedRecipient: result.maskedRecipient,
      message: result.maskedRecipient
        ? `Sample WhatsApp alert sent to ${result.maskedRecipient}.`
        : 'Sample WhatsApp alert sent.',
    });
  } catch (err) {
    return logAndSanitizeError(
      'api/admin/notifications/test-whatsapp',
      err,
      'Unable to send test WhatsApp message right now.'
    );
  }
}
