import { getSiteUrl, isSupabaseConfigured } from '@/lib/env';
import type { NotificationHookPayload } from '@/lib/orders/create-order';
import { createErrorRef } from '@/lib/security/safe-error';
import { maskPhoneNumber } from '@/lib/settings/validation';
import { createAdminClient } from '@/lib/supabase/admin';
import type { BuyerGrade } from '@/lib/supabase/types';
import {
  buildBuyerOrderWhatsAppText,
  buildOwnerOrderWhatsAppText,
  createWhatsAppProviderFromEnv,
  DEFAULT_BUYER_TEMPLATE_NAME,
  DEFAULT_OWNER_TEMPLATE_NAME,
  formatAreaCity,
  normalizeWhatsAppDigits,
  type WhatsAppProvider,
  type WhatsAppSendResult,
} from '@/lib/whatsapp/provider';

export async function withRetry<T>(
  fn: (attempt: number) => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 400
): Promise<{ result?: T; attempts: number; error?: Error }> {
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn(attempt);
      return { result, attempts: attempt };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxAttempts && baseDelayMs > 0) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  return { attempts: maxAttempts, error: lastError };
}

export interface NotifyDependencies {
  whatsappProvider?: WhatsAppProvider | null;
  retryDelayMs?: number;
  sendBuyerConfirmationOverride?: boolean;
}

function stripOuterQuotes(value: string | undefined | null): string {
  const trimmed = (value || '').trim();
  if (
    trimmed.length >= 2 &&
    ((trimmed.startsWith('"') && trimmed.endsWith('"')) ||
      (trimmed.startsWith("'") && trimmed.endsWith("'")))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

export function sanitizeNotificationError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Delivery failed');
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/\b\d{10,14}\b/g, '[PHONE]')
    .slice(0, 240);
}

export function resolveOwnerWhatsAppNumber(): string | null {
  const raw = stripOuterQuotes(process.env.OWNER_WHATSAPP_NUMBER);
  if (!raw) return null;
  const digits = normalizeWhatsAppDigits(raw);
  return digits.length >= 10 ? digits : null;
}

export function getOwnerTemplateName(): string {
  return (
    stripOuterQuotes(process.env.WHATSAPP_TEMPLATE_OWNER) || DEFAULT_OWNER_TEMPLATE_NAME
  );
}

export function getBuyerTemplateName(): string {
  return (
    stripOuterQuotes(process.env.WHATSAPP_TEMPLATE_BUYER) || DEFAULT_BUYER_TEMPLATE_NAME
  );
}

export async function getSendBuyerConfirmationsSetting(): Promise<boolean> {
  if (!isSupabaseConfigured()) return false;
  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('app_settings')
      .select('send_buyer_confirmations')
      .eq('id', 'default')
      .maybeSingle();
    if (error || !data) return false;
    return Boolean((data as { send_buyer_confirmations?: boolean }).send_buyer_confirmations);
  } catch {
    return false;
  }
}

export async function getNotificationChannelStatus(): Promise<{
  whatsappConfigured: boolean;
  maskedOwnerWhatsapp: string | null;
}> {
  const ownerWa = resolveOwnerWhatsAppNumber();
  const whatsappConfigured = Boolean(createWhatsAppProviderFromEnv() && ownerWa);

  return {
    whatsappConfigured,
    maskedOwnerWhatsapp: maskPhoneNumber(ownerWa),
  };
}

async function logNotification(entry: {
  order_id: string | null;
  channel: 'whatsapp';
  recipient: string;
  status: 'sent' | 'failed' | 'skipped';
  attempts: number;
  error_message?: string | null;
  metadata?: Record<string, unknown>;
}) {
  if (!isSupabaseConfigured()) return;
  try {
    const supabase = createAdminClient();
    await supabase.from('notification_logs').insert({
      order_id: entry.order_id,
      channel: entry.channel,
      recipient: entry.recipient,
      status: entry.status,
      attempts: entry.attempts,
      error_message: entry.error_message || null,
      metadata: entry.metadata || {},
    });
  } catch {
    // Never fail order or request flow due to logging
  }
}

async function sendTemplateThenPlainText(params: {
  provider: WhatsAppProvider;
  to: string;
  maskedRecipient: string;
  orderId: string | null;
  target: 'owner' | 'buyer';
  templateName: string;
  bodyParams: string[];
  plainText: string;
  retryDelayMs: number;
  extraMeta?: Record<string, unknown>;
}): Promise<{ ok: boolean; attempts: number; result?: WhatsAppSendResult; error?: Error }> {
  const delivery = await withRetry(
    async (attempt) => {
      let templateErr: Error | null = null;
      try {
        return await params.provider.sendTemplateMessage({
          to: params.to,
          templateName: params.templateName,
          bodyParams: params.bodyParams,
        });
      } catch (err) {
        templateErr = err instanceof Error ? err : new Error(String(err));
        await logNotification({
          order_id: params.orderId,
          channel: 'whatsapp',
          recipient: params.maskedRecipient,
          status: 'failed',
          attempts: attempt,
          error_message: `Template (${params.templateName}) attempt ${attempt} failed: ${sanitizeNotificationError(
            templateErr
          )}`,
          metadata: {
            target: params.target,
            mode: 'template',
            attempt,
            ...(params.extraMeta || {}),
          },
        });
      }

      try {
        return await params.provider.sendTextMessage(params.to, params.plainText);
      } catch (textErr) {
        await logNotification({
          order_id: params.orderId,
          channel: 'whatsapp',
          recipient: params.maskedRecipient,
          status: 'failed',
          attempts: attempt,
          error_message: `Plain-text fallback attempt ${attempt} failed: ${sanitizeNotificationError(
            textErr
          )}`,
          metadata: {
            target: params.target,
            mode: 'text_fallback',
            attempt,
            ...(params.extraMeta || {}),
          },
        });
        throw textErr instanceof Error ? textErr : new Error(String(textErr));
      }
    },
    3,
    params.retryDelayMs
  );

  if (!delivery.error && delivery.result) {
    await logNotification({
      order_id: params.orderId,
      channel: 'whatsapp',
      recipient: params.maskedRecipient,
      status: 'sent',
      attempts: delivery.attempts,
      metadata: {
        target: params.target,
        provider: delivery.result.provider,
        messageId: delivery.result.messageId,
        ...(params.extraMeta || {}),
      },
    });
    return { ok: true, attempts: delivery.attempts, result: delivery.result };
  }

  return {
    ok: false,
    attempts: delivery.attempts,
    error: delivery.error,
  };
}

export async function notifyOrderCreated(
  payload: NotificationHookPayload,
  deps: NotifyDependencies = {}
): Promise<void> {
  const siteUrl = getSiteUrl();
  const orderUrl = `${siteUrl}/admin/orders/${encodeURIComponent(payload.orderId)}`;
  const ownerWa = resolveOwnerWhatsAppNumber();
  const delayMs = deps.retryDelayMs ?? 400;

  const provider =
    deps.whatsappProvider !== undefined ? deps.whatsappProvider : createWhatsAppProviderFromEnv();

  if (!provider || !ownerWa) {
    const maskedWa = maskPhoneNumber(ownerWa) || 'unconfigured';
    await logNotification({
      order_id: payload.orderId,
      channel: 'whatsapp',
      recipient: maskedWa,
      status: 'skipped',
      attempts: 1,
      error_message: !provider
        ? 'WhatsApp Cloud API not configured; manual Send on WhatsApp link active.'
        : 'Owner WhatsApp number is not configured; manual alert skipped.',
      metadata: { target: 'owner', reason: 'not configured', manualLinkAvailable: true },
    });
    return;
  }

  // 1. Send owner alert (template first -> plain text fallback, up to 3 attempts)
  const areaCity = formatAreaCity(payload.buyer.area, payload.buyer.city);
  const ownerText = buildOwnerOrderWhatsAppText({
    orderId: payload.orderId,
    buyerName: payload.buyer.name,
    area: payload.buyer.area,
    city: payload.buyer.city,
    itemCount: payload.items.length,
    orderUrl,
  });

  await sendTemplateThenPlainText({
    provider,
    to: ownerWa,
    maskedRecipient: maskPhoneNumber(ownerWa) || 'owner-whatsapp',
    orderId: payload.orderId,
    target: 'owner',
    templateName: getOwnerTemplateName(),
    bodyParams: [
      payload.orderId,
      payload.buyer.name,
      areaCity,
      String(payload.items.length),
      orderUrl,
    ],
    plainText: ownerText,
    retryDelayMs: delayMs,
  });

  // 2. Send buyer confirmation ONLY when send_buyer_confirmations is ON (default OFF), and NEVER with prices
  const sendBuyerEnabled =
    deps.sendBuyerConfirmationOverride !== undefined
      ? deps.sendBuyerConfirmationOverride
      : await getSendBuyerConfirmationsSetting();

  if (!sendBuyerEnabled) {
    return;
  }

  const rawBuyerPhone = payload.buyer.whatsapp || payload.buyer.phone || '';
  const buyerDigits = normalizeWhatsAppDigits(rawBuyerPhone);
  if (!buyerDigits) {
    return;
  }

  const buyerText = buildBuyerOrderWhatsAppText({
    buyerName: payload.buyer.name,
    orderId: payload.orderId,
    itemCount: payload.items.length,
  });

  await sendTemplateThenPlainText({
    provider,
    to: buyerDigits,
    maskedRecipient: maskPhoneNumber(buyerDigits) || 'buyer-whatsapp',
    orderId: payload.orderId,
    target: 'buyer',
    templateName: getBuyerTemplateName(),
    bodyParams: [payload.buyer.name, payload.orderId, String(payload.items.length)],
    plainText: buyerText,
    retryDelayMs: delayMs,
  });
}

export async function notifyAdminBlockedInquiry(
  payload: {
    buyerName: string;
    grade: BuyerGrade | null;
    phone: string | null;
    totalEstimate: number;
    itemCount: number;
    notes: string | null;
  },
  deps: NotifyDependencies = {}
): Promise<void> {
  const provider =
    deps.whatsappProvider !== undefined ? deps.whatsappProvider : createWhatsAppProviderFromEnv();
  const ownerWa = resolveOwnerWhatsAppNumber();
  if (!provider || !ownerWa) {
    await logNotification({
      order_id: null,
      channel: 'whatsapp',
      recipient: maskPhoneNumber(ownerWa) || 'unconfigured',
      status: 'skipped',
      attempts: 1,
      error_message: 'not configured',
      metadata: { target: 'owner', type: 'blocked_inquiry' },
    });
    return;
  }

  const siteUrl = getSiteUrl();
  const buyersUrl = `${siteUrl}/admin/buyers`;
  const text = `Blocked buyer inquiry from ${payload.buyerName} (${payload.itemCount} item(s)). Open: ${buyersUrl}`;

  await sendTemplateThenPlainText({
    provider,
    to: ownerWa,
    maskedRecipient: maskPhoneNumber(ownerWa) || 'owner-whatsapp',
    orderId: null,
    target: 'owner',
    templateName: getOwnerTemplateName(),
    bodyParams: [
      'BLOCKED-INQ',
      payload.buyerName,
      payload.grade ? `Grade ${payload.grade}` : 'Blocked',
      String(payload.itemCount),
      buyersUrl,
    ],
    plainText: text,
    retryDelayMs: deps.retryDelayMs ?? 300,
    extraMeta: { type: 'blocked_inquiry' },
  });
}

export async function notifyAdminCallbackRequest(
  payload: {
    referenceCode: string;
    buyerName: string;
    grade: BuyerGrade | null;
    area?: string | null;
    city: string | null;
    phone: string;
    notes: string | null;
    itemCount: number;
  },
  deps: NotifyDependencies = {}
): Promise<void> {
  const siteUrl = getSiteUrl();
  const buyersUrl = `${siteUrl}/admin/buyers`;
  const ownerWa = resolveOwnerWhatsAppNumber();
  const delayMs = deps.retryDelayMs ?? 300;
  const areaCity = formatAreaCity(payload.area, payload.city);

  const provider =
    deps.whatsappProvider !== undefined ? deps.whatsappProvider : createWhatsAppProviderFromEnv();
  if (!provider || !ownerWa) {
    await logNotification({
      order_id: null,
      channel: 'whatsapp',
      recipient: maskPhoneNumber(ownerWa) || 'unconfigured',
      status: 'skipped',
      attempts: 1,
      error_message: 'not configured',
      metadata: { target: 'owner', type: 'callback_request', referenceCode: payload.referenceCode },
    });
    return;
  }

  const text = `Callback request ${payload.referenceCode} from ${payload.buyerName} (${areaCity}). ${payload.itemCount} items. Open: ${buyersUrl}`;

  await sendTemplateThenPlainText({
    provider,
    to: ownerWa,
    maskedRecipient: maskPhoneNumber(ownerWa) || 'owner-whatsapp',
    orderId: null,
    target: 'owner',
    templateName: getOwnerTemplateName(),
    bodyParams: [
      payload.referenceCode,
      payload.buyerName,
      areaCity,
      String(payload.itemCount),
      buyersUrl,
    ],
    plainText: text,
    retryDelayMs: delayMs,
    extraMeta: { type: 'callback_request', referenceCode: payload.referenceCode },
  });
}

export async function notifyAdminRegistrationRequest(
  payload: {
    name: string;
    type: string;
    contactPerson?: string | null;
    phone: string;
    area?: string | null;
    city: string;
    notes?: string | null;
  },
  deps: NotifyDependencies = {}
): Promise<void> {
  const siteUrl = getSiteUrl();
  const buyersUrl = `${siteUrl}/admin/buyers?tab=registrations`;
  const ownerWa = resolveOwnerWhatsAppNumber();
  const delayMs = deps.retryDelayMs ?? 300;
  const areaCity = formatAreaCity(payload.area, payload.city);

  const provider =
    deps.whatsappProvider !== undefined ? deps.whatsappProvider : createWhatsAppProviderFromEnv();
  if (!provider || !ownerWa) {
    await logNotification({
      order_id: null,
      channel: 'whatsapp',
      recipient: maskPhoneNumber(ownerWa) || 'unconfigured',
      status: 'skipped',
      attempts: 1,
      error_message: 'not configured',
      metadata: { target: 'owner', type: 'registration_request' },
    });
    return;
  }

  const text = `New registration request from ${payload.name} (${areaCity}), Phone: ${payload.phone}. Review: ${buyersUrl}`;

  await sendTemplateThenPlainText({
    provider,
    to: ownerWa,
    maskedRecipient: maskPhoneNumber(ownerWa) || 'owner-whatsapp',
    orderId: null,
    target: 'owner',
    templateName: getOwnerTemplateName(),
    bodyParams: ['REG-REQ', payload.name, areaCity, '1', buyersUrl],
    plainText: text,
    retryDelayMs: delayMs,
    extraMeta: { type: 'registration_request', buyerName: payload.name },
  });
}

export async function sendTestWhatsApp(options?: {
  whatsappProvider?: WhatsAppProvider | null;
}): Promise<
  | { ok: true; maskedRecipient: string | null }
  | { ok: false; error: string; referenceCode: string; status: number }
> {
  const ownerWa = resolveOwnerWhatsAppNumber();
  const maskedRecipient = maskPhoneNumber(ownerWa);
  const provider =
    options?.whatsappProvider !== undefined
      ? options.whatsappProvider
      : createWhatsAppProviderFromEnv();

  if (!provider || !ownerWa) {
    const referenceCode = createErrorRef();
    await logNotification({
      order_id: null,
      channel: 'whatsapp',
      recipient: maskedRecipient || 'unconfigured',
      status: 'skipped',
      attempts: 1,
      error_message: !provider
        ? 'WhatsApp Cloud API is not configured.'
        : 'Owner WhatsApp number env variable is not configured.',
      metadata: { type: 'test_whatsapp', referenceCode },
    });
    return {
      ok: false,
      status: 400,
      referenceCode,
      error: !provider
        ? `WhatsApp Cloud API is not configured on the server; use the direct wa.me button instead. (Ref: ${referenceCode})`
        : `Owner WhatsApp number is not set on the server. (Ref: ${referenceCode})`,
    };
  }

  const siteUrl = getSiteUrl();
  const orderUrl = `${siteUrl}/admin/orders`;
  const testText = buildOwnerOrderWhatsAppText({
    orderId: 'TEST-0001',
    buyerName: 'Sample Medical Store',
    area: 'Test Area',
    city: 'Thane',
    itemCount: 3,
    orderUrl,
  });

  const outcome = await sendTemplateThenPlainText({
    provider,
    to: ownerWa,
    maskedRecipient: maskedRecipient || 'owner-whatsapp',
    orderId: null,
    target: 'owner',
    templateName: getOwnerTemplateName(),
    bodyParams: ['TEST-0001', 'Sample Medical Store', 'Test Area, Thane', '3', orderUrl],
    plainText: testText,
    retryDelayMs: 250,
    extraMeta: { type: 'test_whatsapp' },
  });

  if (outcome.ok) {
    return { ok: true, maskedRecipient };
  }

  const referenceCode = createErrorRef();
  return {
    ok: false,
    status: 502,
    referenceCode,
    error: `Unable to send test WhatsApp message right now. (Ref: ${referenceCode})`,
  };
}
