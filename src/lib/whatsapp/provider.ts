export interface OrderAlertTemplateParams {
  to: string;
  templateName: string;
  buyerName: string;
  gradeLabel: string;
  orderId: string;
  itemCount: number;
  totalEstimate: string;
  orderUrl: string;
}

export interface WhatsAppSendResult {
  provider: 'meta' | 'twilio';
  messageId?: string;
}

export interface WhatsAppProvider {
  readonly name: 'meta' | 'twilio';
  sendOrderAlertTemplate(params: OrderAlertTemplateParams): Promise<WhatsAppSendResult>;
  sendTextMessage?(to: string, text: string): Promise<WhatsAppSendResult>;
}

/**
 * Exact template text to register in Meta Business Manager (Utility category):
 *
 * Template Name: indrayani_new_order_alert (English - en_US or en)
 * Body:
 *   New B2B Order {{1}} from {{2}} ({{3}}).
 *   Items: {{4}} | Est. Total: {{5}}
 *   View & manage order: {{6}}
 */
export const META_WHATSAPP_TEMPLATE_BODY =
  'New B2B Order {{1}} from {{2}} ({{3}}).\nItems: {{4}} | Est. Total: {{5}}\nView & manage order: {{6}}';

export const DEFAULT_OWNER_WHATSAPP = '919372035310';

export function normalizeWhatsAppDigits(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function formatIndianWhatsAppDisplay(raw: string): string {
  const digits = normalizeWhatsAppDigits(raw);
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  return digits ? `+${digits}` : '+91 93720 35310';
}

export function buildBuyerOrderWhatsAppText(params: {
  orderId: string;
  shopName?: string;
  itemCount: number;
  totalEstimate?: number | null;
}): string {
  const shop = params.shopName?.trim() || 'Indrayani Distributor';
  const parts = [
    `Hello ${shop},`,
    `I have placed Order *${params.orderId}* (${params.itemCount} item${params.itemCount === 1 ? '' : 's'})`,
  ];
  if (params.totalEstimate !== null && params.totalEstimate !== undefined) {
    const rounded = Math.round(Number(params.totalEstimate || 0) * 100) / 100;
    const totalFormatted = Number.isInteger(rounded)
      ? rounded.toLocaleString('en-IN')
      : rounded.toLocaleString('en-IN', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
    parts[1] += `, Est. Total: Rs ${totalFormatted}`;
  }
  parts[1] += '.';
  parts.push('Please share confirmation & dispatch details.');
  return parts.join(' ');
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

export function buildDemoOrderWhatsAppText(params: {
  orderId: string;
  buyerName: string;
  area?: string | null;
  city?: string | null;
  itemCount: number;
  totalEstimate: number;
  orderUrl: string;
}): string {
  const areaPart = formatAreaCity(params.area, params.city);
  const rounded = Math.round(Number(params.totalEstimate || 0) * 100) / 100;
  const totalFormatted = Number.isInteger(rounded)
    ? rounded.toLocaleString('en-IN')
    : rounded.toLocaleString('en-IN', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      });

  return `New order ${params.orderId} received from ${params.buyerName} (${areaPart}): ${params.itemCount} items, about Rs ${totalFormatted}. Open: ${params.orderUrl}`;
}

export function buildWhatsAppMeUrl(toRaw: string, text: string): string | null {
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

  async sendOrderAlertTemplate(params: OrderAlertTemplateParams): Promise<WhatsAppSendResult> {
    const to = normalizeWhatsAppDigits(params.to);
    const url = `https://graph.facebook.com/v21.0/${encodeURIComponent(this.phoneNumberId)}/messages`;

    const body = {
      messaging_product: 'whatsapp',
      to,
      type: 'template',
      template: {
        name: params.templateName,
        language: { code: 'en' },
        components: [
          {
            type: 'body',
            parameters: [
              { type: 'text', text: params.orderId },
              { type: 'text', text: params.buyerName },
              { type: 'text', text: params.gradeLabel },
              { type: 'text', text: String(params.itemCount) },
              { type: 'text', text: params.totalEstimate },
              { type: 'text', text: params.orderUrl },
            ],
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
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(json.error?.message || `Meta WhatsApp API error (${res.status})`);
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
      error?: { message?: string };
    };

    if (!res.ok) {
      throw new Error(json.error?.message || `Meta WhatsApp API error (${res.status})`);
    }

    return {
      provider: 'meta',
      messageId: json.messages?.[0]?.id,
    };
  }
}

export class TwilioWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'twilio' as const;

  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly fromNumber: string
  ) {}

  async sendOrderAlertTemplate(params: OrderAlertTemplateParams): Promise<WhatsAppSendResult> {
    const to = `whatsapp:+${normalizeWhatsAppDigits(params.to)}`;
    const from = this.fromNumber.startsWith('whatsapp:')
      ? this.fromNumber
      : `whatsapp:${this.fromNumber}`;
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      this.accountSid
    )}/Messages.json`;

    const text = `New B2B Order ${params.orderId} from ${params.buyerName} (${params.gradeLabel}). Items: ${params.itemCount} | Est. Total: ${params.totalEstimate}. View: ${params.orderUrl}`;

    const form = new URLSearchParams({
      To: to,
      From: from,
      Body: text,
    });

    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (!res.ok) {
      throw new Error(json.message || `Twilio WhatsApp API error (${res.status})`);
    }

    return {
      provider: 'twilio',
      messageId: json.sid,
    };
  }

  async sendTextMessage(toRaw: string, text: string): Promise<WhatsAppSendResult> {
    const to = `whatsapp:+${normalizeWhatsAppDigits(toRaw)}`;
    const from = this.fromNumber.startsWith('whatsapp:')
      ? this.fromNumber
      : `whatsapp:${this.fromNumber}`;
    const url = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(
      this.accountSid
    )}/Messages.json`;

    const form = new URLSearchParams({
      To: to,
      From: from,
      Body: text,
    });

    const auth = Buffer.from(`${this.accountSid}:${this.authToken}`).toString('base64');
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });

    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string };
    if (!res.ok) {
      throw new Error(json.message || `Twilio WhatsApp API error (${res.status})`);
    }

    return {
      provider: 'twilio',
      messageId: json.sid,
    };
  }
}

export function createWhatsAppProviderFromEnv(): WhatsAppProvider | null {
  const providerName = (process.env.WHATSAPP_PROVIDER || 'meta').toLowerCase();

  if (providerName === 'twilio') {
    const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
    const token = process.env.TWILIO_AUTH_TOKEN?.trim();
    const from = process.env.TWILIO_WHATSAPP_FROM?.trim();
    if (!sid || !token || !from) return null;
    return new TwilioWhatsAppProvider(sid, token, from);
  }

  const token = process.env.WHATSAPP_TOKEN?.trim();
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!token || !phoneNumberId) return null;
  return new MetaCloudWhatsAppProvider(token, phoneNumberId);
}
