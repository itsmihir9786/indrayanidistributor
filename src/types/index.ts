export type CategorySlug =
  | "medicines-otc"
  | "vitamins-supplements"
  | "baby-care"
  | "personal-care"
  | "health-devices"
  | "first-aid"
  | "ayurveda"
  | "elderly-care";

export interface Category {
  id: string;
  name: string;
  slug: CategorySlug | string;
  description: string;
  iconName: string;
  gradientFrom: string;
  gradientTo: string;
  active: boolean;
}

export interface Product {
  id: string;
  name: string;
  brand: string;
  categorySlug: string;
  mrp: number;
  price: number;
  discountPercent: number;
  stock: number;
  shortDescription: string;
  packSize: string;
  prescriptionRequired: boolean;
  active: boolean;
  isBestSeller?: boolean;
  popularity: number;
  gradientFrom: string;
  gradientTo: string;
  createdAt: string;
}

export type OrderStatus =
  | "Placed"
  | "Confirmed"
  | "Packed"
  | "Out for delivery"
  | "Delivered"
  | "Cancelled";

export type DeliveryMode = "delivery" | "pickup";

export type PaymentMethod = "COD" | "UPI" | "Card";

export interface OrderItem {
  productId: string;
  name: string;
  brand: string;
  packSize: string;
  mrp: number;
  price: number;
  quantity: number;
  prescriptionRequired?: boolean;
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus;
  timestamp: string;
  note?: string;
}

export interface Order {
  id: string;
  customerName: string;
  customerPhone: string;
  address: string;
  deliveryMode: DeliveryMode;
  paymentMethod: PaymentMethod;
  paymentStatus: "Paid" | "Pending";
  items: OrderItem[];
  mrpTotal: number;
  subtotal: number;
  couponCode?: string;
  couponDiscount: number;
  deliveryCharge: number;
  totalAmount: number;
  status: OrderStatus;
  statusHistory: OrderStatusHistoryEntry[];
  isPrescriptionOrder: boolean;
  prescriptionImage?: string;
  prescriptionNotes?: string;
  createdAt: string;
  updatedAt: string;
  isNewAlert?: boolean;
}

export interface CartItem {
  productId: string;
  quantity: number;
}

export interface StoreSettings {
  shopName: string;
  tagline: string;
  phone: string;
  whatsappNumber: string;
  email: string;
  address: string;
  timings: string;
  gstNumber: string;
  drugLicenseNo: string;
  deliveryCharge: number;
  freeDeliveryThreshold: number;
  isStoreOpen: boolean;
  closedMessage: string;
}

export interface CustomerSession {
  phone: string;
  name?: string;
  loggedInAt: string;
}

export interface NotificationLog {
  id: string;
  orderId: string;
  customerName: string;
  amount: number;
  channels: ("WhatsApp" | "Telegram" | "Email")[];
  sentAt: string;
  summary: string;
}
