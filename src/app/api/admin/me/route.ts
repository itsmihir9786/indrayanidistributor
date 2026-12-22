import { NextResponse } from 'next/server';
import { getDemoNotificationSummary } from '@/lib/notify';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

export async function GET() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    const demo = getDemoNotificationSummary();
    return NextResponse.json({
      authenticated: true,
      demoMode: demo.demoMode,
      whatsappProviderConfigured: demo.whatsappProviderConfigured,
    });
  } catch (err) {
    return logAndSanitizeError('api/admin/me', err, 'Unable to verify admin session.');
  }
}
