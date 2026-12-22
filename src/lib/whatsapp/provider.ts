export interface TemplateMessageParams {
  to: string;
  templateName: string;
  bodyParams: string[];
  languageCode?: string;
}

export interface WhatsAppSendResult {
  provider: 'meta';
  messageId?: string;
}

export interface WhatsAppProvider {
  readonly name: 'meta';
  sendTemplateMessage(params: TemplateMessageParams): Promise<WhatsAppSendResult>;
  sendTextMessage(to: string, text: string): Promise<WhatsAppSendResult>;
}

/**
 * Approved Meta Cloud API templates (Category: Utility, Language: English / en):
 *
 * 1) Owner alert template (env WHATSAPP_TEMPLATE_OWNER, default: order_received_owner):
 *    "New order {{1}} received from {{2}} ({{3}}). {{4}} items. Open: {{5}}"
 *
 * 2) Buyer confirmation template (env WHATSAPP_TEMPLATE_BUYER, default: order_placed_buyer):
 *    "Hello {{1}}, your order {{2}} has been placed successfully with Indrayani Distributor. {{3}} items. We will confirm it with you shortly."
 */
export const DEFAULT_OWNER_TEMPLATE_NAME = 'order_received_owner';
export const DEFAULT_BUYER_TEMPLATE_NAME = 'order_placed_buyer';

export const META_OWNER_TEMPLATE_BODY =
  'New order {{1}} received from {{2}} ({{3}}). {{4}} items. Open: {{5}}';

export const META_BUYER_TEMPLATE_BODY =
  'Hello {{1}}, your order {{2}} has been placed successfully with Indrayani Distributor. {{3}} items. We will confirm it with you shortly.';

export function normalizeWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function formatIndianWhatsAppDisplay(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = normalizeWhatsAppDigits(raw);
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return digits ? `+${digits}` : null;
}

export function formatAreaCity(area?: string | null, city?: string | null): string {
  const cleanArea = area?.trim() || '';
  const cleanCity = city?.trim() || '';
  if (cleanArea && cleanCity) {
    return cleanArea.toLowerCase() === cleanCity.toLowerCase()
      ? cleanCity
      : `${cleanArea}, ${cleanCity}`;
  }
  return cleanArea || cleanCity || 'N/A';
}

export function buildOwnerOrderWhatsAppText(params: {
  orderId: string;
  buyerName: string;
  area?: string | null;
  city?: string | null;
  itemCount: number;
  orderUrl: string;
}): string {
  const areaPart = formatAreaCity(params.area, params.city);
  return `New order ${params.orderId} received from ${params.buyerName} (${areaPart}). ${params.itemCount} items. Open: ${params.orderUrl}`;
}

export function buildBuyerOrderWhatsAppText(params: {
  buyerName?: string;
  orderId: string;
  itemCount: number;
}): string {
  const buyer = params.buyerName?.trim() || 'Valued Buyer';
  return `Hello ${buyer}, your order ${params.orderId} has been placed successfully with Indrayani Distributor. ${params.itemCount} items. We will confirm it with you shortly.`;
}

export function buildWhatsAppMeUrl(toRaw: string | null | undefined, text: string): string | null {
  if (!toRaw) return null;
  const digits = normalizeWhatsAppDigits(toRaw);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export class MetaCloudWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'meta' as const;

  constructor(
    private readonly token: string,
    private readonly phoneNumberId: string
  ) {}

  async sendTemplateMessage(params: TemplateMessageParams): Promise<WhatsAppSendResult> {
    const to = normalizeWhatsAppDigits(params.to);
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(this.phoneNumberId)}/messages`;

    const body = {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: params.templateName,
        language: { code: params.languageCode || 'en' },
        components: [
          {
            type: 'body',
            parameters: params.bodyParams.map((value) => ({
              type: 'text',
              text: value,
            })),
          },
        ],
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number };
    };

    if (!res.ok) {
      const code = json.error?.code ? ` [${json.error.code}]` : '';
      throw new Error(
        `${json.error?.message || `Meta WhatsApp API error (${res.status})`}${code}`
      );
    }

    return {
      provider: 'meta',
      messageId: json.messages?.[0]?.id,
    };
  }

  async sendTextMessage(toRaw: string, text: string): Promise<WhatsAppSendResult> {
    const to = normalizeWhatsAppDigits(toRaw);
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(this.phoneNumberId)}/messages`;

    const body = {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: {
        preview_url: false,
        body: text,
      },
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });

    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id?: string }[];
      error?: { message?: string; code?: number };
    };

    if (!res.ok) {
      const code = json.error?.code ? ` [${json.error.code}]` : '';
      throw new Error(
        `${json.error?.message || `Meta WhatsApp API error (${res.status})`}${code}`
      );
    }

    return {
      provider: 'meta',
      messageId: json.messages?.[0]?.id,
    };
  }
}

export function createWhatsAppProviderFromEnv(): WhatsAppProvider | null {
  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return null;
  return new MetaCloudWhatsAppProvider(token, phoneNumberId);
}
