"use client";

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import {
  CartItem,
  Category,
  CustomerSession,
  DeliveryMode,
  NotificationLog,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  StoreSettings,
} from "@/types";
import {
  createSeedOrders,
  DEFAULT_SETTINGS,
  SEED_CATEGORIES,
  SEED_PRODUCTS,
} from "@/lib/seed";
import { calculateDiscountPercent, slugify } from "@/lib/utils";

const STORAGE_KEY = "indrayani-distributor-store-v1";
const CHANNEL_NAME = "indrayani-distributor-sync";

export interface CreateOrderInput {
  customerName: string;
  customerPhone: string;
  address: string;
  deliveryMode: DeliveryMode;
  paymentMethod: PaymentMethod;
  items?: OrderItem[];
  couponCode?: string;
}

export interface CreatePrescriptionOrderInput {
  patientName: string;
  phone: string;
  address?: string;
  deliveryMode: DeliveryMode;
  prescriptionImage: string;
  notes?: string;
  requestedProductId?: string;
}

export interface ProductInput {
  name: string;
  brand: string;
  categorySlug: string;
  mrp: number;
  price: number;
  stock: number;
  shortDescription: string;
  packSize: string;
  prescriptionRequired: boolean;
  active: boolean;
  isBestSeller?: boolean;
}

type SyncEvent =
  | {
      type: "STATE_SYNC";
      senderId: string;
      payload: {
        products: Product[];
        categories: Category[];
        orders: Order[];
        settings: StoreSettings;
        notificationLogs: NotificationLog[];
        nextOrderNum: number;
      };
      newOrder?: Order;
      updatedOrder?: Order;
    };

const TAB_ID =
  typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `tab-${Math.random().toString(36).slice(2)}`;

let channelInstance: BroadcastChannel | null = null;
const newOrderListeners = new Set<(order: Order) => void>();
const orderUpdatedListeners = new Set<(order: Order) => void>();

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") {
    return null;
  }
  if (!channelInstance) {
    channelInstance = new BroadcastChannel(CHANNEL_NAME);
  }
  return channelInstance;
}

export function subscribeToNewOrders(cb: (order: Order) => void): () => void {
  newOrderListeners.add(cb);
  return () => {
    newOrderListeners.delete(cb);
  };
}

export function subscribeToOrderUpdates(cb: (order: Order) => void): () => void {
  orderUpdatedListeners.add(cb);
  return () => {
    orderUpdatedListeners.delete(cb);
  };
}

interface IndrayaniStoreState {
  products: Product[];
  categories: Category[];
  orders: Order[];
  settings: StoreSettings;
  notificationLogs: NotificationLog[];
  nextOrderNum: number;

  // Customer local state (per user/browser)
  cart: CartItem[];
  appliedCoupon: string | null;
  customerSession: CustomerSession | null;
  isCartOpen: boolean;
  isAdminAuthenticated: boolean;
  hasHydrated: boolean;

  setHasHydrated: (val: boolean) => void;
  setCartOpen: (open: boolean) => void;

  // Cart Actions
  addToCart: (productId: string, quantity?: number) => { ok: boolean; message: string };
  updateCartQuantity: (productId: string, quantity: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  applyCoupon: (code: string) => { ok: boolean; message: string };
  removeCoupon: () => void;

  // Auth Actions
  loginCustomer: (phone: string, otp: string, name?: string) => { ok: boolean; message: string };
  logoutCustomer: () => void;
  loginAdmin: (password: string) => boolean;
  logoutAdmin: () => void;

  // Order Actions
  createOrder: (input: CreateOrderInput) => Order;
  createPrescriptionOrder: (input: CreatePrescriptionOrderInput) => Order;
  updateOrderStatus: (orderId: string, status: OrderStatus, note?: string) => void;
  clearNewOrderAlert: (orderId: string) => void;

  // Product Actions
  addProduct: (input: ProductInput) => Product;
  updateProduct: (id: string, input: Partial<ProductInput>) => void;
  deleteProduct: (id: string) => void;

  // Category Actions
  addCategory: (name: string, description: string, iconName?: string) => Category;
  updateCategory: (id: string, patch: Partial<Category>) => void;

  // Settings & Reset
  updateSettings: (patch: Partial<StoreSettings>) => void;
  resetDemoData: () => void;

  // Internal sync
  applyExternalSync: (event: SyncEvent) => void;
}

const GRADIENT_MAP: Record<string, [string, string]> = {
  "medicines-otc": ["#0d9488", "#2dd4bf"],
  "vitamins-supplements": ["#059669", "#6ee7b7"],
  "baby-care": ["#0284c7", "#7dd3fc"],
  "personal-care": ["#0f766e", "#5eead4"],
  "health-devices": ["#1d4ed8", "#60a5fa"],
  "first-aid": ["#e11d48", "#fb7185"],
  ayurveda: ["#16a34a", "#86efac"],
  "elderly-care": ["#6d28d9", "#c4b5fd"],
};

function broadcastState(
  state: IndrayaniStoreState,
  extra?: { newOrder?: Order; updatedOrder?: Order }
) {
  const ch = getBroadcastChannel();
  if (!ch) return;
  const event: SyncEvent = {
    type: "STATE_SYNC",
    senderId: TAB_ID,
    payload: {
      products: state.products,
      categories: state.categories,
      orders: state.orders,
      settings: state.settings,
      notificationLogs: state.notificationLogs,
      nextOrderNum: state.nextOrderNum,
    },
    ...extra,
  };
  ch.postMessage(event);
}

export const useStore = create<IndrayaniStoreState>()(
  persist(
    (set, get) => ({
      products: SEED_PRODUCTS,
      categories: SEED_CATEGORIES,
      orders: createSeedOrders(),
      settings: DEFAULT_SETTINGS,
      notificationLogs: [
        {
          id: "notif-seed-1",
          orderId: "IND-1006",
          customerName: "Meera Pawar",
          amount: 554,
          channels: ["WhatsApp", "Telegram", "Email"],
          sentAt: new Date().toISOString(),
          summary: "New UPI order IND-1006 (₹554) dispatched to owner alerts",
        },
      ],
      nextOrderNum: 1007,

      cart: [],
      appliedCoupon: null,
      customerSession: null,
      isCartOpen: false,
      isAdminAuthenticated: false,
      hasHydrated: false,

      setHasHydrated: (val) => set({ hasHydrated: val }),
      setCartOpen: (open) => set({ isCartOpen: open }),

      addToCart: (productId, quantity = 1) => {
        const state = get();
        const product = state.products.find((p) => p.id === productId);
        if (!product) return { ok: false, message: "Product not found." };
        if (!product.active) return { ok: false, message: "Product is currently unavailable." };
        if (product.prescriptionRequired) {
          return {
            ok: false,
            message: "Prescription required. Please upload a valid prescription.",
          };
        }
        if (product.stock <= 0) {
          return { ok: false, message: "This item is currently out of stock." };
        }

        const existing = state.cart.find((c) => c.productId === productId);
        const nextQty = (existing?.quantity || 0) + quantity;
        if (nextQty > product.stock) {
          return {
            ok: false,
            message: `Only ${product.stock} unit(s) available in stock.`,
          };
        }

        const updatedCart = existing
          ? state.cart.map((c) =>
              c.productId === productId ? { ...c, quantity: nextQty } : c
            )
          : [...state.cart, { productId, quantity }];

        set({ cart: updatedCart });
        return { ok: true, message: `${product.name} added to cart` };
      },

      updateCartQuantity: (productId, quantity) => {
        const state = get();
        if (quantity <= 0) {
          set({ cart: state.cart.filter((c) => c.productId !== productId) });
          return;
        }
        const product = state.products.find((p) => p.id === productId);
        const capped = product ? Math.min(quantity, Math.max(1, product.stock)) : quantity;
        set({
          cart: state.cart.map((c) =>
            c.productId === productId ? { ...c, quantity: capped } : c
          ),
        });
      },

      removeFromCart: (productId) => {
        set((state) => ({
          cart: state.cart.filter((c) => c.productId !== productId),
        }));
      },

      clearCart: () => set({ cart: [], appliedCoupon: null }),

      applyCoupon: (code) => {
        const normalized = code.trim().toUpperCase();
        if (normalized === "WELCOME10") {
          set({ appliedCoupon: "WELCOME10" });
          return { ok: true, message: "Coupon WELCOME10 applied! 10% off on cart subtotal." };
        }
        return {
          ok: false,
          message: "Invalid coupon code. Try WELCOME10 for 10% off.",
        };
      },

      removeCoupon: () => set({ appliedCoupon: null }),

      loginCustomer: (phone, otp, name) => {
        const cleanPhone = phone.replace(/\D/g, "").slice(-10);
        if (cleanPhone.length !== 10) {
          return { ok: false, message: "Please enter a valid 10-digit mobile number." };
        }
        if (otp.trim() !== "1234") {
          return { ok: false, message: "Invalid OTP. Use demo OTP 1234." };
        }
        set({
          customerSession: {
            phone: cleanPhone,
            name: name?.trim() || undefined,
            loggedInAt: new Date().toISOString(),
          },
        });
        return { ok: true, message: "Signed in successfully!" };
      },

      logoutCustomer: () => set({ customerSession: null }),

      loginAdmin: (password) => {
        if (password === "admin123") {
          set({ isAdminAuthenticated: true });
          return true;
        }
        return false;
      },

      logoutAdmin: () => set({ isAdminAuthenticated: false }),

      createOrder: (input) => {
        const state = get();
        const sourceItems: OrderItem[] =
          input.items && input.items.length > 0
            ? input.items
            : state.cart
                .map((c) => {
                  const p = state.products.find((prod) => prod.id === c.productId);
                  if (!p) return null;
                  return {
                    productId: p.id,
                    name: p.name,
                    brand: p.brand,
                    packSize: p.packSize,
                    mrp: p.mrp,
                    price: p.price,
                    quantity: c.quantity,
                    prescriptionRequired: p.prescriptionRequired,
                  } as OrderItem;
                })
                .filter((x): x is OrderItem => x !== null);

        const mrpTotal = sourceItems.reduce((sum, i) => sum + i.mrp * i.quantity, 0);
        const subtotal = sourceItems.reduce((sum, i) => sum + i.price * i.quantity, 0);

        const couponCode =
          (input.couponCode ?? state.appliedCoupon)?.toUpperCase() === "WELCOME10"
            ? "WELCOME10"
            : undefined;
        const couponDiscount = couponCode ? Math.round(subtotal * 0.1) : 0;
        const afterCoupon = Math.max(0, subtotal - couponDiscount);

        const deliveryCharge =
          input.deliveryMode === "pickup"
            ? 0
            : afterCoupon >= state.settings.freeDeliveryThreshold
            ? 0
            : state.settings.deliveryCharge;

        const totalAmount = afterCoupon + deliveryCharge;
        const now = new Date().toISOString();
        const orderId = `IND-${state.nextOrderNum}`;
        const cleanPhone = input.customerPhone.replace(/\D/g, "").slice(-10) || input.customerPhone;

        const newOrder: Order = {
          id: orderId,
          customerName: input.customerName.trim(),
          customerPhone: cleanPhone,
          address:
            input.deliveryMode === "pickup"
              ? `Store Pickup — ${state.settings.address}`
              : input.address.trim(),
          deliveryMode: input.deliveryMode,
          paymentMethod: input.paymentMethod,
          paymentStatus: input.paymentMethod === "COD" ? "Pending" : "Paid",
          items: sourceItems,
          mrpTotal,
          subtotal,
          couponCode,
          couponDiscount,
          deliveryCharge,
          totalAmount,
          status: "Placed",
          statusHistory: [
            {
              status: "Placed",
              timestamp: now,
              note:
                input.deliveryMode === "pickup"
                  ? "Order placed for store pickup"
                  : "Order placed for home delivery",
            },
          ],
          isPrescriptionOrder: false,
          createdAt: now,
          updatedAt: now,
          isNewAlert: true,
        };

        // Deduct product stock
        const updatedProducts = state.products.map((prod) => {
          const ordered = sourceItems.find((item) => item.productId === prod.id);
          if (!ordered) return prod;
          return {
            ...prod,
            stock: Math.max(0, prod.stock - ordered.quantity),
          };
        });

        const notifLog: NotificationLog = {
          id: `notif-${Date.now()}`,
          orderId,
          customerName: newOrder.customerName,
          amount: totalAmount,
          channels: ["WhatsApp", "Telegram", "Email"],
          sentAt: now,
          summary: `New ${input.paymentMethod} order ${orderId} from ${newOrder.customerName} (₹${totalAmount})`,
        };

        const shouldClearCart = !input.items || input.items.length === 0;

        set({
          orders: [newOrder, ...state.orders],
          products: updatedProducts,
          nextOrderNum: state.nextOrderNum + 1,
          notificationLogs: [notifLog, ...state.notificationLogs].slice(0, 30),
          ...(shouldClearCart ? { cart: [], appliedCoupon: null } : {}),
        });

        broadcastState(get(), { newOrder });
        return newOrder;
      },

      createPrescriptionOrder: (input) => {
        const state = get();
        const now = new Date().toISOString();
        const orderId = `IND-${state.nextOrderNum}`;
        const cleanPhone = input.phone.replace(/\D/g, "").slice(-10) || input.phone;

        const requestedProd = input.requestedProductId
          ? state.products.find((p) => p.id === input.requestedProductId)
          : undefined;

        const items: OrderItem[] = requestedProd
          ? [
              {
                productId: requestedProd.id,
                name: requestedProd.name,
                brand: requestedProd.brand,
                packSize: requestedProd.packSize,
                mrp: requestedProd.mrp,
                price: requestedProd.price,
                quantity: 1,
                prescriptionRequired: true,
              },
            ]
          : [];

        const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
        const mrpTotal = items.reduce((s, i) => s + i.mrp * i.quantity, 0);
        const deliveryCharge =
          items.length > 0 && input.deliveryMode === "delivery" && subtotal < state.settings.freeDeliveryThreshold
            ? state.settings.deliveryCharge
            : 0;

        const newOrder: Order = {
          id: orderId,
          customerName: input.patientName.trim(),
          customerPhone: cleanPhone,
          address:
            input.deliveryMode === "pickup"
              ? `Store Pickup — ${state.settings.address}`
              : input.address?.trim() || "Address to be confirmed on pharmacist call",
          deliveryMode: input.deliveryMode,
          paymentMethod: "COD",
          paymentStatus: "Pending",
          items,
          mrpTotal,
          subtotal,
          couponDiscount: 0,
          deliveryCharge,
          totalAmount: subtotal + deliveryCharge,
          status: "Placed",
          statusHistory: [
            {
              status: "Placed",
              timestamp: now,
              note: "Prescription uploaded — awaiting pharmacist review",
            },
          ],
          isPrescriptionOrder: true,
          prescriptionImage: input.prescriptionImage,
          prescriptionNotes: input.notes?.trim() || undefined,
          createdAt: now,
          updatedAt: now,
          isNewAlert: true,
        };

        const notifLog: NotificationLog = {
          id: `notif-${Date.now()}`,
          orderId,
          customerName: newOrder.customerName,
          amount: newOrder.totalAmount,
          channels: ["WhatsApp", "Telegram", "Email"],
          sentAt: now,
          summary: `New Prescription Request ${orderId} from ${newOrder.customerName}`,
        };

        set({
          orders: [newOrder, ...state.orders],
          nextOrderNum: state.nextOrderNum + 1,
          notificationLogs: [notifLog, ...state.notificationLogs].slice(0, 30),
        });

        broadcastState(get(), { newOrder });
        return newOrder;
      },

      updateOrderStatus: (orderId, status, note) => {
        const state = get();
        const now = new Date().toISOString();
        let updatedOrder: Order | undefined;

        const nextOrders = state.orders.map((order) => {
          if (order.id !== orderId) return order;
          updatedOrder = {
            ...order,
            status,
            isNewAlert: false,
            updatedAt: now,
            paymentStatus:
              status === "Delivered" ? "Paid" : order.paymentStatus,
            statusHistory: [
              ...order.statusHistory,
              { status, timestamp: now, note },
            ],
          };
          return updatedOrder;
        });

        set({ orders: nextOrders });
        broadcastState(get(), { updatedOrder });
      },

      clearNewOrderAlert: (orderId) => {
        set((state) => ({
          orders: state.orders.map((o) =>
            o.id === orderId ? { ...o, isNewAlert: false } : o
          ),
        }));
      },

      addProduct: (input) => {
        const state = get();
        const [from, to] = GRADIENT_MAP[input.categorySlug] || ["#0d9488", "#2dd4bf"];
        const newProduct: Product = {
          id: `prod-${Date.now()}`,
          name: input.name.trim(),
          brand: input.brand.trim(),
          categorySlug: input.categorySlug,
          mrp: Number(input.mrp),
          price: Number(input.price),
          discountPercent: calculateDiscountPercent(Number(input.mrp), Number(input.price)),
          stock: Number(input.stock),
          shortDescription: input.shortDescription.trim(),
          packSize: input.packSize.trim() || "1 Pack",
          prescriptionRequired: input.prescriptionRequired,
          active: input.active,
          isBestSeller: input.isBestSeller,
          popularity: 80,
          gradientFrom: from,
          gradientTo: to,
          createdAt: new Date().toISOString(),
        };

        set({ products: [newProduct, ...state.products] });
        broadcastState(get());
        return newProduct;
      },

      updateProduct: (id, input) => {
        const state = get();
        const nextProducts = state.products.map((p) => {
          if (p.id !== id) return p;
          const mrp = input.mrp !== undefined ? Number(input.mrp) : p.mrp;
          const price = input.price !== undefined ? Number(input.price) : p.price;
          const categorySlug = input.categorySlug ?? p.categorySlug;
          const [from, to] = GRADIENT_MAP[categorySlug] || [p.gradientFrom, p.gradientTo];
          return {
            ...p,
            ...input,
            mrp,
            price,
            stock: input.stock !== undefined ? Number(input.stock) : p.stock,
            discountPercent: calculateDiscountPercent(mrp, price),
            gradientFrom: from,
            gradientTo: to,
          };
        });
        set({ products: nextProducts });
        broadcastState(get());
      },

      deleteProduct: (id) => {
        set((state) => ({
          products: state.products.filter((p) => p.id !== id),
          cart: state.cart.filter((c) => c.productId !== id),
        }));
        broadcastState(get());
      },

      addCategory: (name, description, iconName = "Pill") => {
        const state = get();
        const newCat: Category = {
          id: `cat-${Date.now()}`,
          name: name.trim(),
          slug: slugify(name),
          description: description.trim(),
          iconName,
          gradientFrom: "#0d9488",
          gradientTo: "#14b8a6",
          active: true,
        };
        set({ categories: [...state.categories, newCat] });
        broadcastState(get());
        return newCat;
      },

      updateCategory: (id, patch) => {
        set((state) => ({
          categories: state.categories.map((c) =>
            c.id === id ? { ...c, ...patch } : c
          ),
        }));
        broadcastState(get());
      },

      updateSettings: (patch) => {
        set((state) => ({
          settings: { ...state.settings, ...patch },
        }));
        broadcastState(get());
      },

      resetDemoData: () => {
        set({
          products: SEED_PRODUCTS,
          categories: SEED_CATEGORIES,
          orders: createSeedOrders(),
          settings: DEFAULT_SETTINGS,
          notificationLogs: [
            {
              id: `notif-reset-${Date.now()}`,
              orderId: "IND-1006",
              customerName: "Meera Pawar",
              amount: 554,
              channels: ["WhatsApp", "Telegram", "Email"],
              sentAt: new Date().toISOString(),
              summary: "Demo dataset restored — 40 products, 8 categories, 6 sample orders",
            },
          ],
          nextOrderNum: 1007,
          cart: [],
          appliedCoupon: null,
        });
        broadcastState(get());
      },

      applyExternalSync: (event) => {
        if (event.senderId === TAB_ID) return;
        set({
          products: event.payload.products,
          categories: event.payload.categories,
          orders: event.payload.orders,
          settings: event.payload.settings,
          notificationLogs: event.payload.notificationLogs,
          nextOrderNum: event.payload.nextOrderNum,
        });
        if (event.newOrder) {
          newOrderListeners.forEach((cb) => cb(event.newOrder!));
        }
        if (event.updatedOrder) {
          orderUpdatedListeners.forEach((cb) => cb(event.updatedOrder!));
        }
      },
    }),
    {
      name: STORAGE_KEY,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({
        products: state.products,
        categories: state.categories,
        orders: state.orders,
        settings: state.settings,
        notificationLogs: state.notificationLogs,
        nextOrderNum: state.nextOrderNum,
        cart: state.cart,
        appliedCoupon: state.appliedCoupon,
        customerSession: state.customerSession,
        isAdminAuthenticated: state.isAdminAuthenticated,
      }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);

// Initialize cross-tab BroadcastChannel + storage fallback once in browser
let listenersInitialized = false;
export function initCrossTabSync() {
  if (typeof window === "undefined" || listenersInitialized) return;
  listenersInitialized = true;

  const ch = getBroadcastChannel();
  if (ch) {
    ch.onmessage = (msg: MessageEvent<SyncEvent>) => {
      if (msg.data?.type === "STATE_SYNC") {
        useStore.getState().applyExternalSync(msg.data);
      }
    };
  }

  window.addEventListener("storage", (e) => {
    if (e.key === STORAGE_KEY && e.newValue) {
      try {
        const parsed = JSON.parse(e.newValue);
        if (parsed?.state) {
          useStore.setState({
            products: parsed.state.products ?? useStore.getState().products,
            categories: parsed.state.categories ?? useStore.getState().categories,
            orders: parsed.state.orders ?? useStore.getState().orders,
            settings: parsed.state.settings ?? useStore.getState().settings,
            notificationLogs:
              parsed.state.notificationLogs ?? useStore.getState().notificationLogs,
            nextOrderNum: parsed.state.nextOrderNum ?? useStore.getState().nextOrderNum,
          });
        }
      } catch {
        // Ignore malformed storage payload
      }
    }
  });
}

// ============================================================================
// Service Facade Functions (ready to swap for Supabase later)
// ============================================================================

export function getProducts(filters?: {
  categorySlug?: string;
  query?: string;
  onlyActive?: boolean;
}): Product[] {
  let list = useStore.getState().products;
  if (filters?.onlyActive !== false) {
    list = list.filter((p) => p.active);
  }
  if (filters?.categorySlug && filters.categorySlug !== "all") {
    list = list.filter((p) => p.categorySlug === filters.categorySlug);
  }
  if (filters?.query?.trim()) {
    const q = filters.query.toLowerCase().trim();
    list = list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.brand.toLowerCase().includes(q) ||
        p.shortDescription.toLowerCase().includes(q)
    );
  }
  return list;
}

export function getProductById(id: string): Product | undefined {
  return useStore.getState().products.find((p) => p.id === id);
}

export function getCategories(onlyActive = true): Category[] {
  const cats = useStore.getState().categories;
  return onlyActive ? cats.filter((c) => c.active) : cats;
}

export function getOrders(): Order[] {
  return useStore.getState().orders;
}

export function getOrderById(id: string): Order | undefined {
  return useStore.getState().orders.find((o) => o.id === id);
}

export function createOrder(input: CreateOrderInput): Order {
  return useStore.getState().createOrder(input);
}

export function createPrescriptionOrder(
  input: CreatePrescriptionOrderInput
): Order {
  return useStore.getState().createPrescriptionOrder(input);
}

export function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  note?: string
): void {
  useStore.getState().updateOrderStatus(orderId, status, note);
}

export function getStoreSettings(): StoreSettings {
  return useStore.getState().settings;
}

export function updateStoreSettings(patch: Partial<StoreSettings>): void {
  useStore.getState().updateSettings(patch);
}

export function resetDemoData(): void {
  useStore.getState().resetDemoData();
}
