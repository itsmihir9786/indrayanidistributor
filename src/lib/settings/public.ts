import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';
import {
  BUSINESS_PLACEHOLDERS,
  resolveSettingOrPlaceholder,
  type PublicAppSettings,
} from './placeholders';

export { BUSINESS_PLACEHOLDERS, resolveSettingOrPlaceholder, type PublicAppSettings };

const DEFAULT_PUBLIC_SETTINGS: PublicAppSettings = {
  showRates: true,
  requirePhoneVerification: true,
  shopName: 'Indrayani Distributor',
  shopPhone: null,
  shopWhatsapp: null,
  shopAddress: null,
  shopGstin: null,
  shopDlno: null,
  dispatchCutoff: null,
  deliveryAreas: null,
  returnPolicyText: null,
};

export async function getPublicAppSettings(): Promise<PublicAppSettings> {
  if (!isSupabaseConfigured()) {
    return DEFAULT_PUBLIC_SETTINGS;
  }

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from('app_settings')
      .select(
        'show_rates, require_phone_verification, shop_name, shop_phone, shop_whatsapp, shop_address, shop_gstin, shop_dlno, dispatch_cutoff, delivery_areas, return_policy_text'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (!error && data) {
      return {
        showRates: Boolean(data.show_rates),
        requirePhoneVerification: Boolean(data.require_phone_verification),
        shopName: data.shop_name || 'Indrayani Distributor',
        shopPhone: data.shop_phone || null,
        shopWhatsapp: data.shop_whatsapp || null,
        shopAddress: data.shop_address || null,
        shopGstin: data.shop_gstin || null,
        shopDlno: data.shop_dlno || null,
        dispatchCutoff: data.dispatch_cutoff || null,
        deliveryAreas: data.delivery_areas || null,
        returnPolicyText: data.return_policy_text || null,
      };
    }

    // Fallback when migration 0003 columns are not yet pushed
    const fallbackRes = await supabase
      .from('app_settings')
      .select(
        'show_rates, require_phone_verification, shop_name, shop_phone, shop_address, shop_gstin, shop_dlno'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (fallbackRes.error || !fallbackRes.data) return DEFAULT_PUBLIC_SETTINGS;

    const d = fallbackRes.data;
    return {
      ...DEFAULT_PUBLIC_SETTINGS,
      showRates: Boolean(d.show_rates),
      requirePhoneVerification: Boolean(d.require_phone_verification),
      shopName: d.shop_name || 'Indrayani Distributor',
      shopPhone: d.shop_phone || null,
      shopAddress: d.shop_address || null,
      shopGstin: d.shop_gstin || null,
      shopDlno: d.shop_dlno || null,
    };
  } catch {
    return DEFAULT_PUBLIC_SETTINGS;
  }
}
