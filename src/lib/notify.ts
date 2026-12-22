import { getSiteUrl, isDemoMode } from '@/lib/env';
import type { NotificationHookPayload } from '@/lib/orders/create-order';
import { createErrorRef } from '@/lib/security/safe-error';
import { maskPhoneNumber } from '@/lib/settings/validation';
import { createAdminClient } from '@/lib/supabase/admin';
import type { BuyerGrade } from '@/lib/supabase/types';
import {
  buildBuyerOrderWhatsAppText,
  buildDemoOrderWhatsAppText,
  createWhatsAppProviderFromEnv,
  DEFAULT_OWNER_WHATSAPP,
  formatAreaCity,
  normalizeWhatsAppDigits,
  type WhatsAppProvider,
} from '@/lib/whatsapp/provider';

function formatInrPlain(amount: number): string {
  return `₹${amount.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  maxAttempts = 3,
  baseDelayMs = 400
): Promise<{ result?: T; attempts: number; error?: Error }> {
  let lastError: Error | undefined;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const result = await fn();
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

export async function getNotificationChannelStatus(targets?: {
  dbEmail?: string | null;
  dbWhatsapp?: string | null;
}): Promise<{
  emailConfigured: boolean;
  whatsappConfigured: boolean;
  maskedAdminEmail: string | null;
  maskedAdminWhatsapp: string | null;
}> {
  const demo = isDemoMode();
  const resolved = demo
    ? await resolveAdminTargets()
    : targets
      ? {
          adminWhatsapp:
            stripOuterQuotes(targets.dbWhatsapp) ||
            stripOuterQuotes(process.env.ADMIN_WHATSAPP_NUMBER) ||
            DEFAULT_OWNER_WHATSAPP,
        }
      : await resolveAdminTargets();

  const whatsappConfigured = Boolean(
    createWhatsAppProviderFromEnv() && resolved.adminWhatsapp
  );

  return {
    emailConfigured: false,
    whatsappConfigured,
    maskedAdminEmail: null,
    maskedAdminWhatsapp: maskPhoneNumber(resolved.adminWhatsapp),
  };
}

export function getDemoNotificationSummary(): {
  demoMode: boolean;
  maskedDemoEmail: string | null;
  maskedDemoWhatsapp: string | null;
  whatsappProviderConfigured: boolean;
  hasDemoWhatsappNumber: boolean;
} {
  const demoMode = isDemoMode();
  const demoWhatsapp =
    stripOuterQuotes(process.env.DEMO_ALERT_WHATSAPP) || DEFAULT_OWNER_WHATSAPP;
  const whatsappProviderConfigured = Boolean(createWhatsAppProviderFromEnv());

  return {
    demoMode,
    maskedDemoEmail: null,
    maskedDemoWhatsapp: demoMode ? maskPhoneNumber(demoWhatsapp) : null,
    whatsappProviderConfigured,
    hasDemoWhatsappNumber: Boolean(demoWhatsapp),
  };
}

async function resolveAdminTargets(): Promise<{
  adminWhatsapp: string;
}> {
  if (isDemoMode()) {
    return {
      adminWhatsapp:
        stripOuterQuotes(process.env.DEMO_ALERT_WHATSAPP) || DEFAULT_OWNER_WHATSAPP,
    };
  }

  let dbWa: string | null = null;
  try {
    const supabase = createAdminClient();
    const { data } = await supabase
      .from('app_settings')
      .select('admin_whatsapp')
      .eq('id', 'default')
      .maybeSingle();
    dbWa = data?.admin_whatsapp || null;
  } catch {
    // Fallback to env vars / default owner WhatsApp
  }

  return {
    adminWhatsapp:
      stripOuterQuotes(dbWa) ||
      stripOuterQuotes(process.env.ADMIN_WHATSAPP_NUMBER) ||
      DEFAULT_OWNER_WHATSAPP,
  };
}

async function logNotification(entry: {
  order_id: string | null;
  channel: 'email' | 'whatsapp';
  recipient: string;
  status: 'sent' | 'failed' | 'skipped';
  attempts: number;
  error_message?: string | null;
  metadata?: Record<string, unknown>;
}) {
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
    // Never fail order flow due to logging
  }
}

export async function notifyOrderCreated(
  payload: NotificationHookPayload,
  deps: NotifyDependencies = {}
): Promise<void> {
  const demoMode = isDemoMode();
  const siteUrl = getSiteUrl();
  const orderUrl = `${siteUrl}/admin/orders/${encodeURIComponent(payload.orderId)}`;
  const targets = await resolveAdminTargets();
  const delayMs = deps.retryDelayMs ?? 400;

  const adminWa = targets.adminWhatsapp || DEFAULT_OWNER_WHATSAPP;
  const provider =
    deps.whatsappProvider !== undefined ? deps.whatsappProvider : createWhatsAppProviderFromEnv();

  if (!provider) {
    const isDev = process.env.NODE_ENV !== 'production';
    const maskedWa = maskPhoneNumber(adminWa);
    if (isDev) {
      console.info(
        `[WHATSAPP] Order ${payload.orderId} ready for manual WhatsApp alert (${payload.items.length} items, Cloud API not configured).`
      );
    }
    await logNotification({
      order_id: payload.orderId,
      channel: 'whatsapp',
      recipient: maskedWa || 'owner-whatsapp',
      status: 'skipped',
      attempts: 1,
      error_message:
        'WhatsApp Cloud API not configured; manual Send on WhatsApp link is active.',
      metadata: { demoMode, manualLinkAvailable: true },
    });
    return;
  }

  const templateName = process.env.WHATSAPP_TEMPLATE_NAME || 'indrayani_new_order_alert';
  const gradeLabel = payload.buyer.grade ? `Grade ${payload.buyer.grade}` : 'Ungraded';
  const ownerAlertText = buildDemoOrderWhatsAppText({
    orderId: payload.orderId,
    buyerName: payload.buyer.name,
    area: payload.buyer.area,
    city: payload.buyer.city,
    itemCount: payload.items.length,
    totalEstimate: payload.totalEstimate,
    orderUrl,
  });

  const sendTemplate = () =>
    provider.sendOrderAlertTemplate({
      to: adminWa,
      templateName,
      buyerName: payload.buyer.name,
      gradeLabel,
      orderId: payload.orderId,
      itemCount: payload.items.length,
      totalEstimate: formatInrPlain(payload.totalEstimate),
      orderUrl,
    });

  // 1. Send order-received alert to Owner / Demo WhatsApp (+91 9372035310 default)
  const ownerRes = await withRetry(async () => {
    if (provider.sendTextMessage) {
      try {
        return await provider.sendTextMessage(adminWa, ownerAlertText);
      } catch {
        return await sendTemplate();
      }
    }
    return await sendTemplate();
  }, 3, delayMs);

  const loggedOwnerRecipient = demoMode
    ? maskPhoneNumber(adminWa) || 'demo-whatsapp'
    : maskPhoneNumber(adminWa) || adminWa;

  if (ownerRes.error) {
    await logNotification({
      order_id: payload.orderId,
      channel: 'whatsapp',
      recipient: loggedOwnerRecipient,
      status: 'failed',
      attempts: ownerRes.attempts,
      error_message: ownerRes.error.message,
      metadata: { target: 'owner', demoMode },
    });
  } else {
    await logNotification({
      order_id: payload.orderId,
      channel: 'whatsapp',
      recipient: loggedOwnerRecipient,
      status: 'sent',
      attempts: ownerRes.attempts,
      metadata: {
        target: 'owner',
        demoMode,
        provider: ownerRes.result?.provider,
        messageId: ownerRes.result?.messageId,
      },
    });
  }

  // 2. Buyer WhatsApp confirmation (NEVER sent in DEMO_MODE=true; never contains buyer grade)
  const rawBuyerPhone = payload.buyer.whatsapp || payload.buyer.phone || '';
  const buyerDigits = normalizeWhatsAppDigits(rawBuyerPhone);
  if (!demoMode && buyerDigits && provider.sendTextMessage) {
    const buyerText = buildBuyerOrderWhatsAppText({
      orderId: payload.orderId,
      itemCount: payload.items.length,
      totalEstimate: payload.totalEstimate,
    });
    const buyerRes = await withRetry(
      () => provider.sendTextMessage!(buyerDigits, buyerText),
      2,
      delayMs
    );
    await logNotification({
      order_id: payload.orderId,
      channel: 'whatsapp',
      recipient: maskPhoneNumber(buyerDigits) || 'buyer',
      status: buyerRes.error ? 'failed' : 'sent',
      attempts: buyerRes.attempts,
      error_message: buyerRes.error?.message || null,
      metadata: { target: 'buyer', provider: buyerRes.result?.provider },
    });
  }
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
  if (!provider) return;

  const targets = await resolveAdminTargets();
  const siteUrl = getSiteUrl();
  const text = `Blocked buyer inquiry from ${payload.buyerName} (Grade ${payload.grade || '-'}, ${
    payload.itemCount
  } item(s), Est. ${formatInrPlain(payload.totalEstimate)}). Check ${siteUrl}/admin/buyers`;

  await withRetry(async () => {
    if (provider.sendTextMessage) {
      return await provider.sendTextMessage(targets.adminWhatsapp, text);
    }
    return await provider.sendOrderAlertTemplate({
      to: targets.adminWhatsapp,
      templateName: process.env.WHATSAPP_TEMPLATE_NAME || 'indrayani_new_order_alert',
      buyerName: `${payload.buyerName} (Blocked)`,
      gradeLabel: payload.grade ? `Grade ${payload.grade}` : 'Ungraded',
      orderId: 'BLOCKED-INQ',
      itemCount: payload.itemCount,
      totalEstimate: formatInrPlain(payload.totalEstimate),
      orderUrl: `${siteUrl}/admin/buyers`,
    });
  }, 2, deps.retryDelayMs ?? 300);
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
  const demoMode = isDemoMode();
  const siteUrl = getSiteUrl();
  const buyersUrl = `${siteUrl}/admin/buyers`;
  const targets = await resolveAdminTargets();
  const delayMs = deps.retryDelayMs ?? 300;
  const gradeLabel = payload.grade ? `Grade ${payload.grade}` : 'Ungraded';
  const areaCity = formatAreaCity(payload.area, payload.city);

  const provider =
    deps.whatsappProvider !== undefined ? deps.whatsappProvider : createWhatsAppProviderFromEnv();
  if (!provider || !targets.adminWhatsapp) {
    return;
  }

  const templateName = process.env.WHATSAPP_TEMPLATE_NAME || 'indrayani_new_order_alert';
  const text = `Callback request ${payload.referenceCode} from ${payload.buyerName} (${areaCity}): ${payload.itemCount} items, callback ${payload.phone}. Open: ${buyersUrl}`;

  const sendTemplate = () =>
    provider.sendOrderAlertTemplate({
      to: targets.adminWhatsapp,
      templateName,
      buyerName: `${payload.buyerName} (CB ${payload.phone})`,
      gradeLabel,
      orderId: payload.referenceCode,
      itemCount: payload.itemCount,
      totalEstimate: 'Callback Requested',
      orderUrl: buyersUrl,
    });

  const res = await withRetry(async () => {
    if (provider.sendTextMessage) {
      try {
        return await provider.sendTextMessage(targets.adminWhatsapp, text);
      } catch {
        return await sendTemplate();
      }
    }
    return await sendTemplate();
  }, 2, delayMs);

  await logNotification({
    order_id: null,
    channel: 'whatsapp',
    recipient: maskPhoneNumber(targets.adminWhatsapp) || (demoMode ? 'demo-whatsapp' : 'admin'),
    status: res.error ? 'failed' : 'sent',
    attempts: res.attempts,
    error_message: res.error?.message || null,
    metadata: { type: 'callback_request', referenceCode: payload.referenceCode },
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
  const demoMode = isDemoMode();
  const siteUrl = getSiteUrl();
  const buyersUrl = `${siteUrl}/admin/buyers?tab=registrations`;
  const targets = await resolveAdminTargets();
  const delayMs = deps.retryDelayMs ?? 300;
  const areaCity = formatAreaCity(payload.area, payload.city);

  const provider =
    deps.whatsappProvider !== undefined ? deps.whatsappProvider : createWhatsAppProviderFromEnv();
  if (!provider || !targets.adminWhatsapp) {
    return;
  }

  const templateName = process.env.WHATSAPP_TEMPLATE_NAME || 'indrayani_new_order_alert';
  const text = `New registration request from ${payload.name} (${areaCity}), Phone: ${payload.phone}. Review: ${buyersUrl}`;

  const sendTemplate = () =>
    provider.sendOrderAlertTemplate({
      to: targets.adminWhatsapp,
      templateName,
      buyerName: payload.name,
      gradeLabel: 'New Registration',
      orderId: 'REG-REQ',
      itemCount: 1,
      totalEstimate: payload.phone,
      orderUrl: buyersUrl,
    });

  const res = await withRetry(async () => {
    if (provider.sendTextMessage) {
      try {
        return await provider.sendTextMessage(targets.adminWhatsapp, text);
      } catch {
        return await sendTemplate();
      }
    }
    return await sendTemplate();
  }, 2, delayMs);

  await logNotification({
    order_id: null,
    channel: 'whatsapp',
    recipient: maskPhoneNumber(targets.adminWhatsapp) || (demoMode ? 'demo-whatsapp' : 'admin'),
    status: res.error ? 'failed' : 'sent',
    attempts: res.attempts,
    error_message: res.error?.message || null,
    metadata: { type: 'registration_request', buyerName: payload.name },
  });
}

export async function sendTestWhatsApp(options?: {
  overrideWhatsapp?: string | null;
  whatsappProvider?: WhatsAppProvider | null;
}): Promise<
  | { ok: true; maskedRecipient: string | null }
  | { ok: false; error: string; referenceCode: string; status: number }
> {
  const demoMode = isDemoMode();
  const targets = await resolveAdminTargets();
  const recipient = demoMode
    ? targets.adminWhatsapp
    : options?.overrideWhatsapp?.trim() || targets.adminWhatsapp;
  const maskedRecipient = maskPhoneNumber(recipient);
  const provider =
    options?.whatsappProvider !== undefined
      ? options.whatsappProvider
      : createWhatsAppProviderFromEnv();

  if (!provider) {
    const referenceCode = createErrorRef();
    await logNotification({
      order_id: null,
      channel: 'whatsapp',
      recipient: maskedRecipient || 'unconfigured',
      status: 'failed',
      attempts: 1,
      error_message: 'WhatsApp provider is not configured.',
      metadata: { type: 'test_whatsapp', referenceCode },
    });
    return {
      ok: false,
      status: 400,
      referenceCode,
      error: `WhatsApp Cloud API is not configured on the server; use the direct wa.me button instead. (Ref: ${referenceCode})`,
    };
  }

  const siteUrl = getSiteUrl();
  const orderUrl = `${siteUrl}/admin/orders`;
  const templateName = process.env.WHATSAPP_TEMPLATE_NAME || 'indrayani_new_order_alert';
  const testText = buildDemoOrderWhatsAppText({
    orderId: 'TEST-0001',
    buyerName: 'Sample Medical Store',
    area: 'Kalyan',
    city: 'Kalyan',
    itemCount: 1,
    totalEstimate: 1050,
    orderUrl,
  });

  try {
    let result;
    if (provider.sendTextMessage) {
      try {
        result = await provider.sendTextMessage(recipient, testText);
      } catch {
        result = await provider.sendOrderAlertTemplate({
          to: recipient,
          templateName,
          buyerName: 'Sample Medical Store',
          gradeLabel: 'Grade B',
          orderId: 'TEST-0001',
          itemCount: 1,
          totalEstimate: formatInrPlain(1050),
          orderUrl,
        });
      }
    } else {
      result = await provider.sendOrderAlertTemplate({
        to: recipient,
        templateName,
        buyerName: 'Sample Medical Store',
        gradeLabel: 'Grade B',
        orderId: 'TEST-0001',
        itemCount: 1,
        totalEstimate: formatInrPlain(1050),
        orderUrl,
      });
    }

    await logNotification({
      order_id: null,
      channel: 'whatsapp',
      recipient: maskedRecipient || 'admin',
      status: 'sent',
      attempts: 1,
      metadata: { type: 'test_whatsapp', demoMode, provider: result.provider, messageId: result.messageId },
    });

    return { ok: true, maskedRecipient };
  } catch (err) {
    const referenceCode = createErrorRef();
    const safeMsg = err instanceof Error ? err.message : 'WhatsApp delivery failed';
    console.error(`[notify:test-whatsapp] ref=${referenceCode}: ${safeMsg}`);
    await logNotification({
      order_id: null,
      channel: 'whatsapp',
      recipient: maskedRecipient || 'admin',
      status: 'failed',
      attempts: 1,
      error_message: 'Test WhatsApp delivery failed.',
      metadata: { type: 'test_whatsapp', referenceCode },
    });
    return {
      ok: false,
      status: 502,
      referenceCode,
      error: `Unable to send test WhatsApp message right now. (Ref: ${referenceCode})`,
    };
  }
}
