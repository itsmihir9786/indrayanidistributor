import { NextResponse } from 'next/server';
import { getNotificationChannelStatus } from '@/lib/notify';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

export async function GET() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    const status = await getNotificationChannelStatus();
    return NextResponse.json({
      authenticated: true,
      whatsappProviderConfigured: status.whatsappConfigured,
    });
  } catch (err) {
    return logAndSanitizeError('api/admin/me', err, 'Unable to verify admin session.');
  }
}
