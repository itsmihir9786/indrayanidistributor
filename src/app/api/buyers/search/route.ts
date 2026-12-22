import { NextResponse } from 'next/server';
import { z } from 'zod';
import { searchBuyersInDb } from '@/lib/buyers/search';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limit';
import { logAndSanitizeError } from '@/lib/security/safe-error';

const querySchema = z.object({
  q: z.string().trim().max(80).default(''),
});

export async function GET(request: Request) {
  const ip = getClientIp(request);
  const rl = checkRateLimit(`buyer-search:${ip}`, 60, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: 'Too many search requests. Please wait a moment.' },
      { status: 429, headers: { 'Retry-After': String(rl.retryAfterSeconds) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({ q: searchParams.get('q') || '' });
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid search query' }, { status: 400 });
  }

  const q = parsed.data.q;
  if (q.length < 2) {
    return NextResponse.json({ suggestions: [] });
  }

  try {
    const suggestions = await searchBuyersInDb(q);
    return NextResponse.json({ suggestions });
  } catch (err) {
    return logAndSanitizeError('api/buyers/search', err, 'Search is temporarily unavailable.');
  }
}
