export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function maskEmailAddress(email: string | null | undefined): string | null {
  if (!email) return null;
  const trimmed = email.trim();
  const atIdx = trimmed.indexOf('@');
  if (atIdx <= 0 || atIdx === trimmed.length - 1) return null;
  const local = trimmed.slice(0, atIdx);
  const domain = trimmed.slice(atIdx + 1);
  if (!domain.includes('.')) return null;
  return `${local[0]}***@${domain}`;
}

export function maskPhoneNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 4) return null;
  const last4 = digits.slice(-4);
  if (digits.length === 10) {
    return `+91*****${last4}`;
  }
  if (digits.length === 12 && digits.startsWith('91')) {
    return `+91*****${last4}`;
  }
  const prefix = digits.slice(0, Math.min(2, Math.max(1, digits.length - 4)));
  const stars = '*'.repeat(Math.max(4, digits.length - prefix.length - 4));
  return `+${prefix}${stars}${last4}`;
}

export function isValidIndianMobile(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  const local10 = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  return /^[6-9]\d{9}$/.test(local10);
}

export function isValidGstin(value: string): boolean {
  return GSTIN_REGEX.test(value.trim().toUpperCase());
}

export interface SettingsValidationErrors {
  shop_name?: string;
  shop_dlno?: string;
  shop_gstin?: string;
  shop_phone?: string;
  shop_whatsapp?: string;
  admin_email?: string;
  admin_whatsapp?: string;
}

export function validateSettingsFields(input: {
  shop_name?: string | null;
  shop_dlno?: string | null;
  shop_gstin?: string | null;
  shop_phone?: string | null;
  shop_whatsapp?: string | null;
  admin_email?: string | null;
  admin_whatsapp?: string | null;
}): SettingsValidationErrors {
  const errors: SettingsValidationErrors = {};

  if (!input.shop_name?.trim()) {
    errors.shop_name = 'Distributor shop name is required.';
  }

  if (!input.shop_dlno?.trim()) {
    errors.shop_dlno = 'Drug Licence number (20B / 21B) cannot be empty.';
  }

  const gstin = input.shop_gstin?.trim() || '';
  if (gstin && !isValidGstin(gstin)) {
    errors.shop_gstin = 'Enter a valid 15-character GSTIN (e.g. 27ABCDE1234F1Z5).';
  }

  const phone = input.shop_phone?.trim() || '';
  if (phone && !isValidIndianMobile(phone)) {
    errors.shop_phone = 'Enter a valid 10-digit Indian mobile number (starting with 6-9).';
  }

  const shopWa = input.shop_whatsapp?.trim() || '';
  if (shopWa && !isValidIndianMobile(shopWa)) {
    errors.shop_whatsapp = 'Enter a valid 10-digit WhatsApp mobile number (starting with 6-9).';
  }

  const adminWa = input.admin_whatsapp?.trim() || '';
  if (adminWa && !isValidIndianMobile(adminWa)) {
    errors.admin_whatsapp = 'Enter a valid 10-digit WhatsApp mobile number (starting with 6-9).';
  }

  const adminEmail = input.admin_email?.trim() || '';
  if (adminEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
    errors.admin_email = 'Enter a valid email address.';
  }

  return errors;
}

export interface MissingFieldItem {
  key: string;
  label: string;
}

export function getMissingBusinessDetails(input: {
  shop_dlno?: string | null;
  shop_gstin?: string | null;
  shop_phone?: string | null;
  shop_whatsapp?: string | null;
  shop_address?: string | null;
  dispatch_cutoff?: string | null;
  delivery_areas?: string | null;
  return_policy_text?: string | null;
}): MissingFieldItem[] {
  const checks: [keyof typeof input, string][] = [
    ['shop_dlno', 'Drug Licence No. (20B / 21B)'],
    ['shop_gstin', 'Shop GSTIN'],
    ['shop_phone', 'Shop Phone'],
    ['shop_whatsapp', 'Buyer Support WhatsApp'],
    ['shop_address', 'Shop Address'],
    ['dispatch_cutoff', 'Same-Day Dispatch Cut-off'],
    ['delivery_areas', 'Delivery Areas Covered'],
    ['return_policy_text', 'Batch & Expiry Return Norms'],
  ];

  const missing: MissingFieldItem[] = [];
  for (const [key, label] of checks) {
    if (!String(input[key] || '').trim()) {
      missing.push({ key: String(key), label });
    }
  }
  return missing;
}
