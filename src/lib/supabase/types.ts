export type BuyerType = 'medical' | 'hospital' | 'clinic' | 'other';
export type BuyerGrade = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type StockStatus = 'in_stock' | 'limited' | 'out_of_stock';
export type CategorySource = 'rule' | 'manual';
export type ImageSource = 'manual' | 'bulk' | 'pdf-auto' | 'pdf-reviewed';
export type OrderStatus =
  | 'new'
  | 'pending_approval'
  | 'confirmed'
  | 'packed'
  | 'dispatched'
  | 'delivered'
  | 'cancelled';

export interface BuyerRow {
  id: string;
  external_code: string | null;
  name: string;
  normalized_name: string;
  type: BuyerType;
  grade: BuyerGrade | null; // INTERNAL ONLY — never serialize to public endpoints
  grade_notes: string | null; // INTERNAL ONLY
  contact_person: string | null;
  phone: string | null;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  area: string | null;
  city: string | null;
  gstin: string | null;
  drug_licence_no: string | null;
  active: boolean;
  source_files: string[];
  created_at: string;
  updated_at: string;
}

/**
 * Strictly sanitized public suggestion returned by /api/buyers/search.
 * Never includes phone, address, GSTIN, DL no, grade, or grade_notes.
 */
export interface PublicBuyerSuggestion {
  id: string;
  name: string;
  type: BuyerType;
  area: string | null;
  city: string | null;
}

/**
 * Signed buyer session payload stored in httpOnly cookie.
 * Never includes grade or grade_notes.
 */
export interface BuyerSession {
  buyerId: string;
  name: string;
  type: BuyerType;
  area: string | null;
  city: string | null;
  verifiedAt: number;
  exp: number;
}

export interface ProductRow {
  id: string;
  external_code: string | null;
  name: string;
  normalized_name: string;
  company: string | null;
  category: string | null;
  legacy_category?: string | null;
  category_source?: CategorySource | null;
  category_confidence?: number | null;
  category_review_reason?: string | null;
  pack: string | null;
  hsn: string | null;
  mrp: number | null;
  rate: number;
  gst_percent: number;
  stock_status: StockStatus;
  active: boolean;
  image_url?: string | null;
  image_thumb_url?: string | null;
  image_source?: ImageSource | null;
  image_updated_at?: string | null;
  source_files: string[];
  created_at: string;
  updated_at: string;
}

export interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  sort_order: number;
  icon_name: string | null;
  is_hidden: boolean;
  created_at: string;
  updated_at: string;
}

export interface CategoryRuleRow {
  id: string;
  pattern: string;
  match_type: 'keyword' | 'regex';
  field: 'name' | 'pack' | 'name_or_pack';
  category: string;
  priority: number;
  confidence: number;
  enabled: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface SearchSynonymRow {
  id: string;
  term: string;
  alias: string;
  needs_review: boolean;
  enabled: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface PublicProduct {
  id: string;
  name: string;
  company: string | null;
  category: string | null;
  pack: string | null;
  hsn: string | null;
  mrp: number | null; // null unless admin enables show_mrp (default OFF)
  stock_status: StockStatus;
  image_url?: string | null;
  image_thumb_url?: string | null;
}

export interface OrderRow {
  id: string; // e.g. IND-0001
  buyer_id: string;
  status: OrderStatus;
  payment_mode: 'direct';
  notes: string | null;
  subtotal_estimate?: number | null;
  gst_estimate?: number | null;
  total_estimate: number;
  created_at: string;
  updated_at: string;
}

export interface OrderItemRow {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name_snapshot: string;
  pack_snapshot: string | null;
  gst_percent_snapshot: number;
  qty: number;
  rate_snapshot: number;
}

export interface GradeSettingRow {
  grade: BuyerGrade;
  max_order_value: number | null;
  requires_approval: boolean;
  blocked: boolean;
  description: string | null;
  updated_at: string;
}

export interface PendingRegistrationRow {
  id: string;
  name: string;
  type: BuyerType;
  contact_person: string | null;
  phone: string;
  whatsapp: string | null;
  email: string | null;
  address: string | null;
  area: string | null;
  city: string | null;
  gstin: string | null;
  drug_licence_no: string | null;
  notes: string | null;
  status: 'pending' | 'approved' | 'rejected';
  approved_buyer_id: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface NotificationLogRow {
  id: string;
  order_id: string | null;
  channel: 'email' | 'whatsapp';
  recipient: string;
  status: 'sent' | 'failed' | 'skipped';
  attempts: number;
  error_message: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface ImportLogRow {
  id: string;
  entity_type: 'buyers' | 'products';
  source_file: string;
  total_rows: number;
  inserted_count: number;
  updated_count: number;
  skipped_count: number;
  error_count: number;
  errors: unknown[];
  imported_by: string | null;
  created_at: string;
}

export interface AppSettingsRow {
  id: 'default';
  show_mrp: boolean;
  show_out_of_stock: boolean;
  store_open: boolean;
  announcement_text: string | null;
  require_phone_verification: boolean;
  send_buyer_confirmations: boolean;
  admin_email?: string | null;
  admin_whatsapp: string | null;
  shop_name: string;
  shop_phone: string | null;
  shop_whatsapp?: string | null;
  shop_address: string | null;
  shop_gstin: string | null;
  shop_dlno: string | null;
  shop_timings?: string | null;
  dispatch_cutoff?: string | null;
  delivery_areas?: string | null;
  min_order_message?: string | null;
  return_policy_text?: string | null;
  updated_at: string;
}
