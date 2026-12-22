import { NextResponse } from 'next/server';
import { getBuyerSessionFromCookies } from '@/lib/auth/buyer-session';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { getPublicAppSettings } from '@/lib/settings/public';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const [session, settings] = await Promise.all([
      getBuyerSessionFromCookies(),
      getPublicAppSettings(),
    ]);

    const buyerSignInEnabled = Boolean(process.env.BUYER_SHARED_PASSWORD?.trim());
    const adminSignInEnabled = Boolean(process.env.ADMIN_LOGIN_PASSWORD?.trim());

    if (!session) {
      return NextResponse.json({
        authenticated: false,
        buyer: null,
        settings,
        buyerSignInEnabled,
        adminSignInEnabled,
      });
    }

    return NextResponse.json({
      authenticated: true,
      buyer: {
        buyerId: session.buyerId,
        name: session.name,
        type: session.type,
        area: session.area,
        city: session.city,
      },
      settings,
      buyerSignInEnabled,
      adminSignInEnabled,
    });
  } catch (err) {
    return logAndSanitizeError('api/buyers/session', err, 'Unable to read session right now.');
  }
}
