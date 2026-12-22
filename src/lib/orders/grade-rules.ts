import type { BuyerGrade, GradeSettingRow } from '@/lib/supabase/types';

export interface GradeEvaluationResult {
  allowed: boolean;
  blocked: boolean;
  status: 'new' | 'pending_approval' | null;
  buyerMessage: string;
}

/**
 * Pure server-side evaluation of internal buyer grade rules.
 * Buyer-facing messages NEVER mention internal grades, scores, or limits.
 */
export function evaluateGradeRule(
  grade: BuyerGrade | null | undefined,
  setting: Pick<GradeSettingRow, 'max_order_value' | 'requires_approval' | 'blocked'> | null | undefined,
  totalEstimate: number
): GradeEvaluationResult {
  if (!grade || !setting) {
    return {
      allowed: true,
      blocked: false,
      status: 'new',
      buyerMessage:
        'Order placed! Indrayani Distributor will contact you shortly to confirm and arrange payment directly.',
    };
  }

  if (setting.blocked) {
    return {
      allowed: false,
      blocked: true,
      status: null,
      buyerMessage: 'Please contact the distributor to place an order.',
    };
  }

  const maxOrderVal =
    setting.max_order_value !== null && setting.max_order_value !== undefined
      ? Number(setting.max_order_value)
      : null;

  const exceedsLimit = maxOrderVal !== null && totalEstimate > maxOrderVal;

  if (setting.requires_approval || exceedsLimit) {
    return {
      allowed: true,
      blocked: false,
      status: 'pending_approval',
      buyerMessage:
        'Your order request has been submitted and is pending distributor confirmation. Indrayani Distributor will contact you shortly to confirm and arrange payment directly.',
    };
  }

  return {
    allowed: true,
    blocked: false,
    status: 'new',
    buyerMessage:
      'Order placed! Indrayani Distributor will contact you shortly to confirm and arrange payment directly.',
  };
}
