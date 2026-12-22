export type BuyerType = 'medical' | 'hospital' | 'clinic' | 'other';
export type Grade = 'A' | 'B' | 'C' | 'D' | 'E' | 'F';
export type StockStatus = 'in_stock' | 'limited' | 'out_of_stock';

export interface SheetInspection {
  file: string;
  sheet: string;
  rowCount: number;
  headerRowIndex: number; // 1-based for display
  columns: {
    index: number;
    name: string;
    meaning: string;
    confidence: 'high' | 'medium' | 'low';
  }[];
  sampleRows: Record<string, string>[];
  detectedKind: 'buyers' | 'products' | 'lookup' | 'transactions' | 'empty' | 'unknown';
}

export interface CleanedBuyer {
  external_code: string | null; // e.g. Marg ORDNO
  name: string;
  normalized_name: string;
  type: BuyerType;
  grade: Grade | null;
  grade_notes: string | null;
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
}

export interface CleanedProduct {
  external_code: string | null; // e.g. Marg CODE
  name: string;
  normalized_name: string;
  company: string | null;
  category: string | null;
  pack: string | null;
  hsn: string | null;
  mrp: number | null;
  rate: number;
  gst_percent: number;
  stock_status: StockStatus;
  active: boolean;
  source_files: string[];
}

export type ReviewAction = 'dropped' | 'merged' | 'guessed' | 'flagged';

export interface ReviewItem {
  source_file: string;
  sheet: string;
  row_number: number;
  entity_type: 'buyer' | 'product';
  action: ReviewAction;
  reason: string;
  record_name: string;
  details: string;
}

export interface CleaningSummary {
  buyersInput: number;
  buyersCleaned: number;
  buyersDropped: number;
  buyersMerged: number;
  productsInput: number;
  productsCleaned: number;
  productsDropped: number;
  productsMerged: number;
  reviewItemsCount: number;
}
