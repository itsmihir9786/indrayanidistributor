import { describe, it, expect, vi, beforeEach } from 'vitest';
import { withRetry } from '../notify';
import type { NotificationHookPayload } from '../orders/create-order';
import {
  buildBuyerOrderWhatsAppText,
  buildDemoOrderWhatsAppText,
  buildWhatsAppMeUrl,
  DEFAULT_OWNER_WHATSAPP,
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
    email: 'buyer@shreemedical.in',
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
  ],
};

describe('WhatsApp-only notification system & retry helpers', () => {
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

  it('builds buyer-safe WhatsApp text without leaking internal grade and owner self-message URL for +91 9372035310', () => {
    expect(DEFAULT_OWNER_WHATSAPP).toBe('919372035310');

    const buyerText = buildBuyerOrderWhatsAppText({
      orderId: 'IND-0042',
      shopName: 'Indrayani Distributor',
      itemCount: 3,
    });
    expect(buyerText).toContain('IND-0042');
    expect(buyerText).toContain('3 items');
    expect(buyerText.toLowerCase()).not.toContain('grade');
    expect(buyerText).not.toMatch(/Rs\.?\s*\d+|₹/i);

    const ownerText = buildDemoOrderWhatsAppText({
      orderId: 'IND-0042',
      buyerName: 'Shree Medical & General Stores',
      area: 'Station Road',
      city: 'Kalyan',
      itemCount: 3,
      totalEstimate: 2500,
      orderUrl: 'https://portal.example.com/admin/orders/IND-0042',
    });
    const url = buildWhatsAppMeUrl(DEFAULT_OWNER_WHATSAPP, ownerText);
    expect(url).toMatch(/^https:\/\/wa\.me\/919372035310\?text=/);
  });

  beforeEach(() => {
    vi.resetModules();
    delete process.env.DEMO_MODE;
    delete process.env.DEMO_ALERT_WHATSAPP;
    delete process.env.ADMIN_WHATSAPP_NUMBER;
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  });

  it('defaults owner WhatsApp to 919372035310, retries failures 3x without throwing, and sends buyer confirmation in live mode', async () => {
    const logged: Record<string, unknown>[] = [];

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({ data: null, error: null }),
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

    const { notifyOrderCreated } = await import('../notify');

    // 1. Failing provider retries 3 times, logs WhatsApp failure (no email logs), and never throws
    const failingWhatsapp: WhatsAppProvider = {
      name: 'meta',
      sendOrderAlertTemplate: vi.fn(async () => {
        throw new Error('Meta API 500');
      }),
    };

    await expect(
      notifyOrderCreated(SAMPLE_PAYLOAD, {
        whatsappProvider: failingWhatsapp,
        retryDelayMs: 1,
      })
    ).resolves.toBeUndefined();

    expect(failingWhatsapp.sendOrderAlertTemplate).toHaveBeenCalledTimes(3);
    expect(failingWhatsapp.sendOrderAlertTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ to: '919372035310' })
    );
    expect(logged.some((l) => l.channel === 'email')).toBe(false);
    expect(logged[0]).toMatchObject({
      order_id: 'IND-0042',
      channel: 'whatsapp',
      status: 'failed',
      attempts: 3,
      error_message: 'Meta API 500',
    });

    // 2. Working provider sends text message to owner (+91 9372035310) AND confirmation to buyer phone
    logged.length = 0;
    const sendTextMessage = vi.fn(async (_to: string, _text: string) => {
      void _to;
      void _text;
      return {
        provider: 'meta' as const,
        messageId: 'wa-msg-1',
      };
    });
    const sendOrderAlertTemplate = vi.fn(async () => ({
      provider: 'meta' as const,
      messageId: 'wa-tpl-1',
    }));

    await notifyOrderCreated(SAMPLE_PAYLOAD, {
      whatsappProvider: { name: 'meta', sendTextMessage, sendOrderAlertTemplate },
      retryDelayMs: 1,
    });

    expect(sendTextMessage).toHaveBeenCalledTimes(2);
    expect(sendTextMessage.mock.calls[0][0]).toBe('919372035310');
    expect(sendTextMessage.mock.calls[0][1]).toContain('New order IND-0042 received from');
    expect(sendTextMessage.mock.calls[1][0]).toBe('919822012345');
    expect(String(sendTextMessage.mock.calls[1][1]).toLowerCase()).not.toContain('grade');
    expect(logged.every((l) => l.channel === 'whatsapp' && l.status === 'sent')).toBe(true);
  });

  it('in DEMO_MODE=true routes order, callback, and registration alerts only to DEMO_ALERT_WHATSAPP, suppresses buyer confirmation, and falls back to template', async () => {
    const logged: Record<string, unknown>[] = [];
    process.env.DEMO_MODE = 'true';
    process.env.DEMO_ALERT_WHATSAPP = '919800001111';
    process.env.ADMIN_WHATSAPP_NUMBER = '919899999999';
    process.env.NEXT_PUBLIC_SITE_URL = 'https://portal.example.com';

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      admin_whatsapp: '919877777777',
                    },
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

    const {
      notifyOrderCreated,
      notifyAdminCallbackRequest,
      notifyAdminRegistrationRequest,
      sendTestWhatsApp,
    } = await import('../notify');

    const sendTextMessage = vi.fn(async (_to: string, _text: string) => {
      void _to;
      void _text;
      return { provider: 'meta' as const, messageId: 'wa-txt-1' };
    });
    const sendOrderAlertTemplate = vi.fn(async () => ({
      provider: 'meta' as const,
      messageId: 'wa-tpl-1',
    }));

    const demoPayload: NotificationHookPayload = {
      ...SAMPLE_PAYLOAD,
      buyer: {
        ...SAMPLE_PAYLOAD.buyer,
        area: 'Station Road',
      },
    };

    await notifyOrderCreated(demoPayload, {
      whatsappProvider: { name: 'meta', sendTextMessage, sendOrderAlertTemplate },
      retryDelayMs: 1,
    });

    // Sent ONLY ONCE (to DEMO_ALERT_WHATSAPP); never to buyer phone in demo mode
    expect(sendTextMessage).toHaveBeenCalledTimes(1);
    expect(sendTextMessage.mock.calls[0][0]).toBe('919800001111');
    expect(sendTextMessage.mock.calls[0][0]).not.toBe('919822012345');
    expect(sendTextMessage.mock.calls[0][1]).toBe(
      'New order IND-0042 received from Shree Medical & General Stores (Station Road, Kalyan): 1 items, about Rs 2,500. Open: https://portal.example.com/admin/orders/IND-0042'
    );
    expect(sendOrderAlertTemplate).not.toHaveBeenCalled();

    // Test fallback to approved template when text message fails
    const failingTextWa: WhatsAppProvider = {
      name: 'meta',
      sendTextMessage: vi.fn(async () => {
        throw new Error('(#131047) Re-engagement message requires template');
      }),
      sendOrderAlertTemplate: vi.fn(async () => ({
        provider: 'meta' as const,
        messageId: 'wa-fallback-1',
      })),
    };

    await notifyOrderCreated(demoPayload, {
      whatsappProvider: failingTextWa,
      retryDelayMs: 1,
    });
    expect(failingTextWa.sendOrderAlertTemplate).toHaveBeenCalledTimes(1);
    expect(failingTextWa.sendOrderAlertTemplate).toHaveBeenCalledWith(
      expect.objectContaining({ to: '919800001111' })
    );

    // Callback & Registration alerts also go ONLY to demo WhatsApp
    sendTextMessage.mockClear();

    await notifyAdminCallbackRequest(
      {
        referenceCode: 'CB-1234',
        buyerName: 'City Chemist',
        grade: 'C',
        area: 'Dombivli',
        city: 'Thane',
        phone: '+919811122233',
        notes: 'Call after 5pm',
        itemCount: 3,
      },
      {
        whatsappProvider: { name: 'meta', sendTextMessage, sendOrderAlertTemplate },
        retryDelayMs: 1,
      }
    );

    await notifyAdminRegistrationRequest(
      {
        name: 'New Health Clinic',
        type: 'clinic',
        contactPerson: 'Dr. Rao',
        phone: '+919844455566',
        area: 'Kopri',
        city: 'Thane',
        notes: 'Please approve',
      },
      {
        whatsappProvider: { name: 'meta', sendTextMessage, sendOrderAlertTemplate },
        retryDelayMs: 1,
      }
    );

    expect(sendTextMessage).toHaveBeenCalledTimes(2);
    for (const c of sendTextMessage.mock.calls) {
      expect(c[0]).toBe('919800001111');
    }

    // Test WhatsApp ignores override in DEMO_MODE and uses demo destination
    sendTextMessage.mockClear();
    const waTestRes = await sendTestWhatsApp({
      overrideWhatsapp: '919800099999',
      whatsappProvider: { name: 'meta', sendTextMessage, sendOrderAlertTemplate },
    });
    expect(waTestRes).toEqual({ ok: true, maskedRecipient: '+91*****1111' });
    expect(sendTextMessage.mock.calls[0][0]).toBe('919800001111');
    expect(logged.some((l) => l.channel === 'email')).toBe(false);
  });

  it('does not error when WhatsApp Cloud API is unconfigured and order creation always succeeds', async () => {
    const logged: Record<string, unknown>[] = [];
    process.env.DEMO_MODE = 'true';
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'anon';
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'service';

    const buyerId = '11111111-1111-4111-8111-111111111111';
    const prodId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

    vi.doMock('@/lib/supabase/admin', () => ({
      createAdminClient: () => ({
        from: (table: string) => {
          if (table === 'app_settings') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: { show_rates: true, require_phone_verification: true, shop_name: 'Indrayani' },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'buyers') {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () => ({
                    data: {
                      id: buyerId,
                      name: 'Demo Buyer',
                      grade: 'A',
                      phone: '+919822012345',
                      whatsapp: '+919822012345',
                      email: 'buyer@example.com',
                      address: 'Road 1',
                      area: 'Market',
                      city: 'Pune',
                      active: true,
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'products') {
            return {
              select: () => ({
                in: async () => ({
                  data: [
                    {
                      id: prodId,
                      name: 'Tab A',
                      pack: '10S',
                      mrp: 100,
                      rate: 80,
                      gst_percent: 5,
                      active: true,
                      stock_status: 'in_stock',
                    },
                  ],
                  error: null,
                }),
              }),
            };
          }
          if (table === 'grade_settings') {
            return {
              select: () => ({
                eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
              }),
            };
          }
          if (table === 'orders') {
            return {
              insert: (payload: Record<string, unknown>) => ({
                select: () => ({
                  single: async () => ({
                    data: {
                      id: 'IND-0099',
                      ...payload,
                      created_at: '2026-12-15T10:00:00Z',
                      updated_at: '2026-12-15T10:00:00Z',
                    },
                    error: null,
                  }),
                }),
              }),
            };
          }
          if (table === 'order_items') {
            return {
              insert: (rows: Record<string, unknown>[]) => ({
                select: async () => ({
                  data: rows.map((r, i) => ({ id: `it-${i}`, ...r })),
                  error: null,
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

    const { notifyOrderCreated } = await import('../notify');
    const { placeOrderForBuyer } = await import('../orders/create-order');

    const outcome = await placeOrderForBuyer(
      {
        buyerId,
        items: [{ productId: prodId, qty: 2 }],
      },
      {
        onOrderCreated: (payload) =>
          notifyOrderCreated(payload, {
            whatsappProvider: null,
            retryDelayMs: 1,
          }),
      }
    );

    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.order.id).toBe('IND-0099');
    }

    expect(logged.some((l) => l.channel === 'email')).toBe(false);
    const waLog = logged.find((l) => l.channel === 'whatsapp');
    expect(waLog).toMatchObject({ channel: 'whatsapp', status: 'skipped' });
  });
});
