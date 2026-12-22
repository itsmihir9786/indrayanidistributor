import * as crypto from 'crypto';

const CMP_KEY = 'indrayani-distributor-timing-safe-compare';

/**
 * Constant-time password equality check using keyed HMAC digests so
 * different input lengths never cause early-exit timing leaks.
 */
export function timingSafePasswordEqual(input: string, expected: string): boolean {
  if (!expected || !input) return false;
  const aDigest = crypto.createHmac('sha256', CMP_KEY).update(input, 'utf8').digest();
  const bDigest = crypto.createHmac('sha256', CMP_KEY).update(expected, 'utf8').digest();
  return crypto.timingSafeEqual(aDigest, bDigest);
}
