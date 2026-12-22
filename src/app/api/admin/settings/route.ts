import { NextResponse } from 'next/server';
import { z } from 'zod';
import { UNCATEGORISED_CATEGORY } from '@/lib/categories/constants';
import { isSupabaseConfigured } from '@/lib/env';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import {
  getMissingBusinessDetails,
  isValidGstin,
  isValidIndianMobile,
  maskPhoneNumber,
} from '@/lib/settings/validation';
import { createAdminClient } from '@/lib/supabase/admin';
import { getAuthenticatedAdmin } from '@/lib/supabase/server';

const optionalPhoneSchema = z
  .string()
  .trim()
  .max(40)
  .refine((v) => !v || isValidIndianMobile(v), 'Enter a valid 10-digit Indian mobile number')
  .nullable()
  .optional();

const settingsPatchSchema = z.object({
  appSettings: z
    .object({
      show_mrp: z.boolean().default(false),
      show_out_of_stock: z.boolean().default(true),
      store_open: z.boolean().default(true),
      announcement_text: z.string().trim().max(300).nullable().optional(),
      require_phone_verification: z.boolean().default(true),
      send_buyer_confirmations: z.boolean().default(false),
      shop_name: z.string().trim().min(1, 'Distributor shop name is required').max(150),
      shop_phone: optionalPhoneSchema,
      shop_whatsapp: optionalPhoneSchema,
      shop_address: z.string().trim().max(300).nullable().optional(),
      shop_gstin: z
        .string()
        .trim()
        .max(30)
        .refine((v) => !v || isValidGstin(v), 'Enter a valid 15-character GSTIN')
        .nullable()
        .optional(),
      shop_dlno: z.string().trim().max(100).nullable().optional(),
      shop_timings: z.string().trim().max(150).nullable().optional(),
      dispatch_cutoff: z.string().trim().max(150).nullable().optional(),
      delivery_areas: z.string().trim().max(400).nullable().optional(),
      min_order_message: z.string().trim().max(300).nullable().optional(),
      return_policy_text: z.string().trim().max(2000).nullable().optional(),
    })
    .optional(),
  gradeSettings: z
    .array(
      z.object({
        grade: z.enum(['A', 'B', 'C', 'D', 'E', 'F']),
        max_order_value: z.number().nonnegative().nullable(),
        requires_approval: z.boolean(),
        blocked: z.boolean(),
        description: z.string().max(300).nullable().optional(),
      })
    )
    .optional(),
});

function normalizeAppSettings(raw: Record<string, unknown> | null) {
  return {
    id: 'default' as const,
    show_mrp: Boolean(raw?.show_mrp),
    show_out_of_stock:
      raw?.show_out_of_stock === undefined ? true : Boolean(raw.show_out_of_stock),
    store_open: raw?.store_open === undefined ? true : Boolean(raw.store_open),
    announcement_text: (raw?.announcement_text as string | null) || null,
    require_phone_verification:
      raw?.require_phone_verification === undefined
        ? true
        : Boolean(raw.require_phone_verification),
    send_buyer_confirmations: Boolean(raw?.send_buyer_confirmations),
    admin_whatsapp: null,
    shop_name: String(raw?.shop_name || 'Indrayani Distributor'),
    shop_phone: (raw?.shop_phone as string | null) || null,
    shop_whatsapp: (raw?.shop_whatsapp as string | null) || null,
    shop_address: (raw?.shop_address as string | null) || null,
    shop_gstin: (raw?.shop_gstin as string | null) || null,
    shop_dlno: (raw?.shop_dlno as string | null) || null,
    shop_timings: (raw?.shop_timings as string | null) || null,
    dispatch_cutoff: (raw?.dispatch_cutoff as string | null) || null,
    delivery_areas: (raw?.delivery_areas as string | null) || null,
    min_order_message: (raw?.min_order_message as string | null) || null,
    return_policy_text: (raw?.return_policy_text as string | null) || null,
    updated_at: String(raw?.updated_at || new Date().toISOString()),
  };
}

function buildOverviewEnvStatus(appSettings: ReturnType<typeof normalizeAppSettings>) {
  const tokenSet = Boolean(process.env.WHATSAPP_TOKEN?.trim());
  const phoneIdSet = Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID?.trim());
  const ownerNumber = process.env.OWNER_WHATSAPP_NUMBER?.trim() || '';
  const ownerWhatsappSet = Boolean(ownerNumber);
  const buyerPasswordSet = Boolean(process.env.BUYER_SHARED_PASSWORD?.trim());
  const adminPassword = process.env.ADMIN_LOGIN_PASSWORD?.trim() || '';
  const adminPasswordSet = Boolean(adminPassword);
  const missing = getMissingBusinessDetails(appSettings);

  return {
    businessDetailsComplete: missing.length === 0,
    missingBusinessCount: missing.length,
    whatsappConfigured: tokenSet && phoneIdSet && ownerWhatsappSet,
    whatsappTokenSet: tokenSet,
    whatsappPhoneIdSet: phoneIdSet,
    ownerWhatsappSet,
    maskedOwnerWhatsapp: maskPhoneNumber(ownerNumber) || null,
    buyerPasswordSet,
    adminPasswordSet,
    adminPasswordLengthOk: adminPassword.length >= 12,
    templateOwnerName:
      process.env.WHATSAPP_TEMPLATE_OWNER?.trim() || 'order_received_owner',
    templateBuyerName:
      process.env.WHATSAPP_TEMPLATE_BUYER?.trim() || 'order_placed_buyer',
  };
}

async function buildSettingsPayload(supabase: ReturnType<typeof createAdminClient>) {
  const [
    appRes,
    gradeRes,
    logsRes,
    totalProductsRes,
    withImagesRes,
    assignedCatsRes,
    missingPackRes,
  ] = await Promise.all([
    supabase.from('app_settings').select('*').eq('id', 'default').maybeSingle(),
    supabase.from('grade_settings').select('*').order('grade', { ascending: true }),
    supabase
      .from('notification_logs')
      .select('id, order_id, channel, status, attempts, error_message, recipient, created_at')
      .order('created_at', { ascending: false })
      .limit(20),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('active', true),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('active', true)
      .not('image_url', 'is', null),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('active', true)
      .not('category', 'is', null)
      .neq('category', UNCATEGORISED_CATEGORY),
    supabase
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('active', true)
      .or('pack.is.null,pack.eq.'),
  ]);

  if (appRes.error) throw appRes.error;
  if (gradeRes.error) throw gradeRes.error;

  const appSettings = normalizeAppSettings(
    (appRes.data as Record<string, unknown> | null) || null
  );
  const envOverview = buildOverviewEnvStatus(appSettings);

  const recentNotifications = logsRes.error
    ? []
    : ((logsRes.data || []) as {
        id: string;
        order_id: string | null;
        channel: string;
        status: string;
        attempts: number;
        error_message: string | null;
        recipient: string | null;
        created_at: string;
      }[]).map((row) => ({
        id: row.id,
        order_id: row.order_id,
        channel: row.channel,
        status: row.status,
        attempts: row.attempts,
        error_message: row.error_message || null,
        masked_recipient: maskPhoneNumber(row.recipient) || row.recipient || null,
        created_at: row.created_at,
      }));

  return {
    appSettings,
    gradeSettings: gradeRes.data || [],
    overview: {
      ...envOverview,
      totalProductsCount: totalProductsRes.count || 0,
      imagesAssignedCount: withImagesRes.count || 0,
      categoriesAssignedCount: assignedCatsRes.count || 0,
      missingPackCount: missingPackRes.count || 0,
    },
    recentNotifications,
  };
}

export async function GET() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    if (!isSupabaseConfigured()) {
      const appSettings = normalizeAppSettings(null);
      return NextResponse.json({
        appSettings,
        gradeSettings: [],
        overview: {
          ...buildOverviewEnvStatus(appSettings),
          totalProductsCount: 0,
          imagesAssignedCount: 0,
          categoriesAssignedCount: 0,
          missingPackCount: 0,
        },
        recentNotifications: [],
      });
    }

    const supabase = createAdminClient();
    const payload = await buildSettingsPayload(supabase);
    return NextResponse.json(payload);
  } catch (err) {
    return logAndSanitizeError('api/admin/settings:get', err, 'Unable to load settings.');
  }
}

export async function PATCH(request: Request) {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json().catch(() => null);
    const parsed = settingsPatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || 'Invalid settings payload' },
        { status: 400 }
      );
    }

    const supabase = createAdminClient();

    if (parsed.data.appSettings) {
      const a = parsed.data.appSettings;
      const basePayload = {
        id: 'default' as const,
        require_phone_verification: a.require_phone_verification,
        shop_name: a.shop_name,
        shop_phone: a.shop_phone || null,
        shop_address: a.shop_address || null,
        shop_gstin: a.shop_gstin ? a.shop_gstin.trim().toUpperCase() : null,
        shop_dlno: a.shop_dlno || null,
      };
      const extendedPayload = {
        ...basePayload,
        show_mrp: Boolean(a.show_mrp),
        show_out_of_stock: Boolean(a.show_out_of_stock),
        store_open: Boolean(a.store_open),
        announcement_text: a.announcement_text || null,
        send_buyer_confirmations: Boolean(a.send_buyer_confirmations),
        shop_whatsapp: a.shop_whatsapp || null,
        shop_timings: a.shop_timings || null,
        dispatch_cutoff: a.dispatch_cutoff || null,
        delivery_areas: a.delivery_areas || null,
        min_order_message: a.min_order_message || null,
        return_policy_text: a.return_policy_text || null,
      };

      const { error } = await supabase
        .from('app_settings')
        .upsert(extendedPayload, { onConflict: 'id' });

      if (error) {
        // Partial fallback in case migration 0007 columns have not yet been applied
        const legacyPayload = {
          ...basePayload,
          shop_whatsapp: a.shop_whatsapp || null,
          dispatch_cutoff: a.dispatch_cutoff || null,
          delivery_areas: a.delivery_areas || null,
          return_policy_text: a.return_policy_text || null,
        };
        const fallback = await supabase
          .from('app_settings')
          .upsert(legacyPayload, { onConflict: 'id' });
        if (fallback.error) {
          const minimalFallback = await supabase
            .from('app_settings')
            .upsert(basePayload, { onConflict: 'id' });
          if (minimalFallback.error) {
            return logAndSanitizeError(
              'api/admin/settings:patch-app',
              minimalFallback.error,
              'Unable to save portal settings.'
            );
          }
        }
      }
    }

    if (parsed.data.gradeSettings && parsed.data.gradeSettings.length > 0) {
      const { error } = await supabase
        .from('grade_settings')
        .upsert(parsed.data.gradeSettings, { onConflict: 'grade' });
      if (error) {
        return logAndSanitizeError(
          'api/admin/settings:patch-grades',
          error,
          'Unable to save grade settings.'
        );
      }
    }

    const payload = await buildSettingsPayload(supabase);
    return NextResponse.json(payload);
  } catch (err) {
    return logAndSanitizeError('api/admin/settings:patch', err, 'Unable to save settings.');
  }
}
