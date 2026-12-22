import { NextResponse } from 'next/server';

export function createErrorRef(): string {
  const bytes = new Uint8Array(3);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 3; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `ERR-${hex}`;
}

const ENV_VAR_PATTERN =
  /\b[A-Z][A-Z0-9_]{2,}_(?:KEY|SECRET|TOKEN|PASS|PASSWORD|EMAIL|NUMBER|HOST|USER|SID|URL)\b/;

const SENSITIVE_ERROR_PATTERN =
  /Invalid (?:server|public) environment configuration|service_role|postgres|PostgREST|ECONNREFUSED|ENOTFOUND|PGRST\d+|\bat\s+\S+\s*\(|"code"\s*:\s*"invalid_type"/i;

const EMAIL_IN_TEXT_PATTERN = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;

function containsSensitiveDetail(text: string): boolean {
  return (
    ENV_VAR_PATTERN.test(text) ||
    SENSITIVE_ERROR_PATTERN.test(text) ||
    EMAIL_IN_TEXT_PATTERN.test(text)
  );
}

export function sanitizeClientErrorMessage(
  raw: unknown,
  fallback = 'Something went wrong while completing this request. Please try again.'
): string {
  const ref = createErrorRef();
  if (typeof raw !== 'string') {
    if (raw instanceof Error && raw.message && !containsSensitiveDetail(raw.message)) {
      const msg = raw.message.trim();
      if (msg.length > 0 && msg.length <= 220) return msg;
    }
    return `${fallback} (Ref: ${ref})`;
  }

  const trimmed = raw.trim();
  if (!trimmed || containsSensitiveDetail(trimmed) || trimmed.length > 240) {
    return `${fallback} (Ref: ${ref})`;
  }
  return trimmed;
}

export function logAndSanitizeError(
  context: string,
  err: unknown,
  friendlyMessage = 'Service temporarily unavailable. Please try again shortly.',
  status = 500
): NextResponse {
  const referenceCode = createErrorRef();
  const safeDetail = err instanceof Error ? err.message : 'Unexpected server error';
  console.error(`[${context}] ref=${referenceCode}: ${safeDetail}`);
  return NextResponse.json(
    {
      error: `${friendlyMessage} (Ref: ${referenceCode})`,
      referenceCode,
    },
    { status }
  );
}
