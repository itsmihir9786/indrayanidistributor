import { NextResponse } from 'next/server';
import { sendTestWhatsApp } from '@/lib/notify';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

export async function POST() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const result = await sendTestWhatsApp();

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
