import { beforeEach, describe, expect, it, vi } from 'vitest';
import { withRetry } from '../notify';
import type { NotificationHookPayload } from '../orders/create-order';
import {
  buildBuyerOrderWhatsAppText,
  buildOwnerOrderWhatsAppText,
  buildWhatsAppMeUrl,
  DEFAULT_BUYER_TEMPLATE_NAME,
  DEFAULT_OWNER_TEMPLATE_NAME,
  type WhatsAppProvider,
} from '../whatsapp/provider';

const SAMPLE_PAYLOAD: NotificationHookPayload = {
  orderId: 'IND-0042',
  buyer: {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Shree Medical & General Stores',
    grade: 'B',
    phone: '+919822012345',
    whatsapp: '+919822012345',
    email: 'buyer@example.in',
    address: 'Shop 4, Station Road',
    city: 'Kalyan',
  },
  status: 'new',
  totalEstimate: 2500,
  notes: 'Send today evening',
  items: [
    {
      product_name_snapshot: 'Merotas 1GM INJ',
      pack_snapshot: 'INJ',
      qty: 10,
      rate_snapshot: 250,
    },
    {
      product_name_snapshot: 'Dolo 650 Tab',
      pack_snapshot: '15S',
      qty: 5,
      rate_snapshot: 30,
    },
  ],
};

describe('Stage 5 & Amendments: Live WhatsApp notifications', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_SITE_URL = 'https://www.indrayanidistributors.com';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon-key';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service-role-key';
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    delete process.env.OWNER_WHATSAPP_NUMBER;
    delete process.env.WHATSAPP_TEMPLATE_OWNER;
    delete process.env.WHATSAPP_TEMPLATE_BUYER;
  });

  it('retries failed async operations up to 3 times with backoff', async () => {
    let calls = 0;
    const res = await withRetry(
      async () => {
        calls++;
        if (calls < 3) throw new Error('Transient WhatsApp API timeout');
        return 'ok';
      },
      3,
      1
    );
    expect(calls).toBe(3);
    expect(res.attempts).toBe(3);
    expect(res.result).toBe('ok');
    expect(res.error).toBeUndefined();
  });

  it('builds buyer WhatsApp text with zero prices, totals, or grades', () => {
    const buyerText = buildBuyerOrderWhatsAppText({
      buyerName: 'Shree Medical & General Stores',
      orderId: 'IND-0042',
      itemCount: 2,
    });
    expect(buyerText).toBe(
      'Hello Shree Medical & General Stores, your order IND-0042 has been placed successfully with Indrayani Distributor. 2 items. We will confirm it with you shortly.'
    );
    expect(buyerText.toLowerCase()).not.toContain('grade');
    expect(buyerText).not.toMatch(/Rs\.?|₹|2500|2,500|total/i);

    const ownerText = buildOwnerOrderWhatsAppText({
      orderId: 'IND-0042',
      buyerName: 'Shree Medical & General Stores',
      area: 'Station Road',
      city: 'Kalyan',
      itemCount: 2,
      orderUrl: 'https://www.indrayanidistributors.com/admin/orders/IND-0042',
    });
    expect(ownerText).toBe(
      'New order IND-0042 received from Shree Medical & General Stores (Station Road, Kalyan). 2 items. Open: https://www.indrayanidistributors.com/admin/orders/IND-0042'
    );

    const url = buildWhatsAppMeUrl('919800001234', ownerText);
    expect(url).toMatch(/^https:\/\/wa\.me\/919800001234\?text=/);
  });

  it('nothing is sent and order creation succeeds when WhatsApp Cloud API is unconfigured', async () => {
    const logged: Record<string, unknown>[] = [];
    const fetchSpy = vi.fn();
    global.fetch = fetchSpy as unknown as typeof fetch;

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'notification_logs') {
            return {
              insert: async (row: Record<string, unknown>) => {
                logged.push(row);
                return { error: null };
              },
            };
          }
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { send_buyer_confirmations: true },
                    error: null,
                  }),
                }),
              }),
            };
          }
          return {};
        },
      }),
    }));

    const { notifyOrderCreated } = await import('@/lib/notify');
    await notifyOrderCreated(SAMPLE_PAYLOAD, { whatsappProvider: null, retryDelayMs: 0 });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(logged.some((l) => l.status === 'skipped')).toBe(true);

    delete process.env.NEXT_PUBLIC_SUPABASE_URL;
    const { placeOrderForBuyer } = await import('@/lib/orders/create-order');
    const { getLocalStore } = await import('@/lib/local-store');

    const localBuyer = getLocalStore().buyers[0];
    const localProd = getLocalStore().products.find((p) => p.stock_status !== 'out_of_stock')!;

    const result = await placeOrderForBuyer(
      {
        buyerId: localBuyer.id,
        items: [{ productId: localProd.id, qty: 1 }],
        notes: 'Unconfigured Cloud API test',
      },
      {
        onOrderCreated: (payload) =>
          notifyOrderCreated(payload, { whatsappProvider: null, retryDelayMs: 0 }),
      }
    );

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.order.id).toMatch(/^IND-/);
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('routes owner alerts to OWNER_WHATSAPP_NUMBER and suppresses buyer confirmations while toggle is OFF', async () => {
    process.env.OWNER_WHATSAPP_NUMBER = '919811112222';
    const logged: Record<string, unknown>[] = [];

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { send_buyer_confirmations: false },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'notification_logs') {
            return {
              insert: async (row: Record<string, unknown>) => {
                logged.push(row);
                return { error: null };
              },
            };
          }
          return {};
        },
      }),
    }));

    const sendTemplateMessage = vi.fn().mockResolvedValue({
      provider: 'meta',
      messageId: 'wamid.owner.1',
    });
    const sendTextMessage = vi.fn();

    const provider: WhatsAppProvider = {
      name: 'meta',
      sendTemplateMessage,
      sendTextMessage,
    };

    const { notifyOrderCreated } = await import('@/lib/notify');
    await notifyOrderCreated(SAMPLE_PAYLOAD, {
      whatsappProvider: provider,
      retryDelayMs: 0,
    });

    // Sent ONLY to OWNER_WHATSAPP_NUMBER (never to buyer phone while toggle is OFF)
    expect(sendTemplateMessage).toHaveBeenCalledTimes(1);
    expect(sendTemplateMessage).toHaveBeenCalledWith({
      to: '919811112222',
      templateName: DEFAULT_OWNER_TEMPLATE_NAME,
      bodyParams: [
        'IND-0042',
        'Shree Medical & General Stores',
        'Kalyan',
        '2',
        'https://www.indrayanidistributors.com/admin/orders/IND-0042',
      ],
    });
    expect(sendTextMessage).not.toHaveBeenCalled();
    expect(logged.every((l) => (l.metadata as { target?: string })?.target !== 'buyer')).toBe(true);
  });

  it('sends buyer confirmation without any prices when toggle is ON, tries template first, falls back to plain text, retries, and never breaks orders on failure', async () => {
    process.env.OWNER_WHATSAPP_NUMBER = '919811112222';
    const logged: Record<string, unknown>[] = [];

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { send_buyer_confirmations: true },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'notification_logs') {
            return {
              insert: async (row: Record<string, unknown>) => {
                logged.push(row);
                return { error: null };
              },
            };
          }
          return {};
        },
      }),
    }));

    // 1. Template fails -> falls back to plain text for BOTH owner and buyer
    const sendTemplateMessage = vi.fn().mockRejectedValue(new Error('Template unapproved (#132001)'));
    const sendTextMessage = vi.fn().mockResolvedValue({
      provider: 'meta',
      messageId: 'wamid.text.fallback',
    });

    const fallbackProvider: WhatsAppProvider = {
      name: 'meta',
      sendTemplateMessage,
      sendTextMessage,
    };

    const { notifyOrderCreated } = await import('@/lib/notify');
    await notifyOrderCreated(SAMPLE_PAYLOAD, {
      whatsappProvider: fallbackProvider,
      retryDelayMs: 0,
    });

    expect(sendTemplateMessage).toHaveBeenCalledTimes(2); // owner + buyer template tried first
    expect(sendTextMessage).toHaveBeenCalledTimes(2); // plain text fallback succeeded for both
    expect(sendTextMessage.mock.calls[0][0]).toBe('919811112222');
    expect(sendTextMessage.mock.calls[1][0]).toBe('919822012345');

    // Buyer message must NEVER contain prices or totals
    const buyerSentText = String(sendTextMessage.mock.calls[1][1]);
    expect(buyerSentText).not.toMatch(/Rs\.?|₹|2500|2,500|250|total|grade/i);
    expect(buyerSentText).toContain('IND-0042');
    expect(buyerSentText).toContain('2 items');
    expect(DEFAULT_BUYER_TEMPLATE_NAME).toBe('order_placed_buyer');

    // 2. Total failure across 3 retries logs sanitized errors without throwing
    logged.length = 0;
    const alwaysFailProvider: WhatsAppProvider = {
      name: 'meta',
      sendTemplateMessage: vi
        .fn()
        .mockRejectedValue(new Error('Bearer secret-token-123 failed')),
      sendTextMessage: vi.fn().mockRejectedValue(new Error('Graph API 500 timeout')),
    };

    await expect(
      notifyOrderCreated(SAMPLE_PAYLOAD, {
        whatsappProvider: alwaysFailProvider,
        retryDelayMs: 0,
        sendBuyerConfirmationOverride: false,
      })
    ).resolves.toBeUndefined();

    expect(alwaysFailProvider.sendTemplateMessage).toHaveBeenCalledTimes(3);
    expect(alwaysFailProvider.sendTextMessage).toHaveBeenCalledTimes(3);
    expect(JSON.stringify(logged)).not.toContain('secret-token-123');
    expect(logged.some((l) => l.status === 'failed')).toBe(true);
  });
});
