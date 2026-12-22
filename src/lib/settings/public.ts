import { createAdminClient } from '@/lib/supabase/admin';
import { isSupabaseConfigured } from '@/lib/env';
import {
  BUSINESS_PLACEHOLDERS,
  resolveSettingOrPlaceholder,
  type PublicAppSettings,
} from './placeholders';

export { BUSINESS_PLACEHOLDERS, resolveSettingOrPlaceholder, type PublicAppSettings };

const DEFAULT_PUBLIC_SETTINGS: PublicAppSettings = {
  showMrp: false,
  showOutOfStock: true,
  storeOpen: true,
  announcementText: null,
  requirePhoneVerification: true,
  shopName: 'Indrayani Distributor',
  shopPhone: null,
  shopWhatsapp: null,
  shopAddress: null,
  shopGstin: null,
  shopDlno: null,
  shopTimings: null,
  dispatchCutoff: null,
  deliveryAreas: null,
  minOrderMessage: null,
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
        'show_mrp, show_out_of_stock, store_open, announcement_text, require_phone_verification, shop_name, shop_phone, shop_whatsapp, shop_address, shop_gstin, shop_dlno, shop_timings, dispatch_cutoff, delivery_areas, min_order_message, return_policy_text'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (!error && data) {
      return {
        showMrp: Boolean(data.show_mrp),
        showOutOfStock: data.show_out_of_stock === undefined ? true : Boolean(data.show_out_of_stock),
        storeOpen: data.store_open === undefined ? true : Boolean(data.store_open),
        announcementText: data.announcement_text || null,
        requirePhoneVerification: Boolean(data.require_phone_verification),
        shopName: data.shop_name || 'Indrayani Distributor',
        shopPhone: data.shop_phone || null,
        shopWhatsapp: data.shop_whatsapp || null,
        shopAddress: data.shop_address || null,
        shopGstin: data.shop_gstin || null,
        shopDlno: data.shop_dlno || null,
        shopTimings: data.shop_timings || null,
        dispatchCutoff: data.dispatch_cutoff || null,
        deliveryAreas: data.delivery_areas || null,
        minOrderMessage: data.min_order_message || null,
        returnPolicyText: data.return_policy_text || null,
      };
    }

    // Fallback when migration 0007 columns are not yet applied in Supabase
    const fallbackRes = await supabase
      .from('app_settings')
      .select(
        'require_phone_verification, shop_name, shop_phone, shop_whatsapp, shop_address, shop_gstin, shop_dlno, dispatch_cutoff, delivery_areas, return_policy_text'
      )
      .eq('id', 'default')
      .maybeSingle();

    if (!fallbackRes.error && fallbackRes.data) {
      const d = fallbackRes.data;
      return {
        ...DEFAULT_PUBLIC_SETTINGS,
        requirePhoneVerification: Boolean(d.require_phone_verification),
        shopName: d.shop_name || 'Indrayani Distributor',
        shopPhone: d.shop_phone || null,
        shopWhatsapp: d.shop_whatsapp || null,
        shopAddress: d.shop_address || null,
        shopGstin: d.shop_gstin || null,
        shopDlno: d.shop_dlno || null,
        dispatchCutoff: d.dispatch_cutoff || null,
        deliveryAreas: d.delivery_areas || null,
        returnPolicyText: d.return_policy_text || null,
      };
    }

    return DEFAULT_PUBLIC_SETTINGS;
  } catch {
    return DEFAULT_PUBLIC_SETTINGS;
  }
}
