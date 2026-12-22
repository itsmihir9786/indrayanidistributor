export interface PublicAppSettings {
  showMrp: boolean;
  showOutOfStock: boolean;
  storeOpen: boolean;
  announcementText: string | null;
  requirePhoneVerification: boolean;
  shopName: string;
  shopPhone: string | null;
  shopWhatsapp: string | null;
  shopAddress: string | null;
  shopGstin: string | null;
  shopDlno: string | null;
  shopTimings: string | null;
  dispatchCutoff: string | null;
  deliveryAreas: string | null;
  minOrderMessage: string | null;
  returnPolicyText: string | null;
}

export const BUSINESS_PLACEHOLDERS = {
  shopPhone: '[Placeholder: Add Distributor Phone in Admin Settings]',
  shopWhatsapp: '[Placeholder: Add Business WhatsApp No. in Admin Settings]',
  shopAddress: '[Placeholder: Add Registered Wholesale Address in Admin Settings]',
  shopGstin: '[Placeholder: Add GSTIN in Admin Settings]',
  shopDlno: '[Placeholder: Add 20B / 21B Drug Licence No. in Admin Settings]',
  dispatchCutoff: '[Placeholder: Add Same-Day Dispatch Cut-off in Admin Settings]',
  deliveryAreas: '[Placeholder: Add Serviceable Delivery Areas in Admin Settings]',
  returnPolicyText:
    '[Placeholder: Add Batch & Expiry Return Norms in Admin Settings — intact packs, original invoice & batch/expiry verification required]',
} as const;

export function resolveSettingOrPlaceholder(
  value: string | null | undefined,
  placeholder: string
): { value: string; isPlaceholder: boolean } {
  const trimmed = value?.trim();
  if (trimmed) {
    return { value: trimmed, isPlaceholder: false };
  }
  return { value: placeholder, isPlaceholder: true };
}
