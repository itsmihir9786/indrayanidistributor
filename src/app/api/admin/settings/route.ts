import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getDemoNotificationSummary, getNotificationChannelStatus } from '@/lib/notify';
import { logAndSanitizeError } from '@/lib/security/safe-error';
import { isValidGstin, isValidIndianMobile } from '@/lib/settings/validation';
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
      require_phone_verification: z.boolean(),
      admin_email: z.string().trim().email('Enter a valid email address').nullable().or(z.literal('')).optional(),
      admin_whatsapp: optionalPhoneSchema,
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
      dispatch_cutoff: z.string().trim().max(150).nullable().optional(),
      delivery_areas: z.string().trim().max(400).nullable().optional(),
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

async function buildSettingsPayload(supabase: ReturnType<typeof createAdminClient>) {
  const [appRes, gradeRes, logsRes] = await Promise.all([
    supabase.from('app_settings').select('*').eq('id', 'default').maybeSingle(),
    supabase.from('grade_settings').select('*').order('grade', { ascending: true }),
    supabase
      .from('notification_logs')
      .select('id, order_id, channel, status, attempts, created_at')
      .order('created_at', { ascending: false })
      .limit(10),
  ]);

  if (appRes.error) {
    throw appRes.error;
  }
  if (gradeRes.error) {
    throw gradeRes.error;
  }

  const notificationStatus = await getNotificationChannelStatus({
    dbEmail: appRes.data?.admin_email || null,
    dbWhatsapp: appRes.data?.admin_whatsapp || null,
  });

  return {
    appSettings: appRes.data,
    gradeSettings: gradeRes.data || [],
    notificationStatus,
    demoStatus: getDemoNotificationSummary(),
    recentNotifications: logsRes.error ? [] : logsRes.data || [],
  };
}

export async function GET() {
  try {
    const admin = await getAuthenticatedAdmin();
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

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
        admin_email: a.admin_email || null,
        admin_whatsapp: a.admin_whatsapp || null,
        shop_name: a.shop_name,
        shop_phone: a.shop_phone || null,
        shop_address: a.shop_address || null,
        shop_gstin: a.shop_gstin ? a.shop_gstin.trim().toUpperCase() : null,
        shop_dlno: a.shop_dlno || null,
      };
      const extendedPayload = {
        ...basePayload,
        show_mrp: Boolean(a.show_mrp),
        shop_whatsapp: a.shop_whatsapp || null,
        dispatch_cutoff: a.dispatch_cutoff || null,
        delivery_areas: a.delivery_areas || null,
        return_policy_text: a.return_policy_text || null,
      };

      const { error } = await supabase
        .from('app_settings')
        .upsert(extendedPayload, { onConflict: 'id' });

      if (error) {
        const fallback = await supabase
          .from('app_settings')
          .upsert(basePayload, { onConflict: 'id' });
        if (fallback.error) {
          return logAndSanitizeError(
            'api/admin/settings:patch-app',
            fallback.error,
            'Unable to save portal settings.'
          );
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
