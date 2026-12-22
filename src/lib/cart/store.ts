"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { PublicProduct, StockStatus } from "@/lib/supabase/types";

export interface B2BCartItem {
  productId: string;
  name: string;
  company: string | null;
  pack: string | null;
  mrp: number | null;
  stockStatus: StockStatus;
  qty: number;
}

interface B2BCartState {
  items: B2BCartItem[];
  notes: string;
  isDrawerOpen: boolean;
  hasHydrated: boolean;
  setHasHydrated: (v: boolean) => void;
  setDrawerOpen: (open: boolean) => void;
  setNotes: (notes: string) => void;
  addItem: (product: PublicProduct, qty: number) => void;
  updateQty: (productId: string, qty: number) => void;
  applyProductUpdates: (
    updates: {
      id: string;
      mrp: number | null;
      stock_status: StockStatus;
    }[]
  ) => void;
  removeItem: (productId: string) => void;
  clearCart: () => void;
}

export interface B2BCartSummary {
  totalQty: number;
  itemCount: number;
}

export function computeCartTotals(items: B2BCartItem[]): B2BCartSummary {
  let totalQty = 0;
  for (const item of items) {
    totalQty += item.qty;
  }
  return {
    totalQty,
    itemCount: items.length,
  };
}

export const useB2BCart = create<B2BCartState>()(
  persist(
    (set) => ({
      items: [],
      notes: "",
      isDrawerOpen: false,
      hasHydrated: false,
      setHasHydrated: (v) => set({ hasHydrated: v }),
      setDrawerOpen: (open) => set({ isDrawerOpen: open }),
      setNotes: (notes) => set({ notes }),
      addItem: (product, qty) =>
        set((state) => {
          const safeQty = Math.max(1, Math.min(10000, Math.floor(qty || 1)));
          const idx = state.items.findIndex((i) => i.productId === product.id);
          if (idx >= 0) {
            const next = [...state.items];
            next[idx] = {
              ...next[idx],
              mrp: product.mrp,
              stockStatus: product.stock_status,
              qty: Math.min(10000, next[idx].qty + safeQty),
            };
            return { items: next };
          }
          return {
            items: [
              ...state.items,
              {
                productId: product.id,
                name: product.name,
                company: product.company,
                pack: product.pack,
                mrp: product.mrp,
                stockStatus: product.stock_status,
                qty: safeQty,
              },
            ],
          };
        }),
      updateQty: (productId, qty) =>
        set((state) => {
          if (qty <= 0) {
            return { items: state.items.filter((i) => i.productId !== productId) };
          }
          const safeQty = Math.min(10000, Math.floor(qty));
          return {
            items: state.items.map((i) =>
              i.productId === productId ? { ...i, qty: safeQty } : i
            ),
          };
        }),
      applyProductUpdates: (updates) =>
        set((state) => {
          const map = new Map(updates.map((u) => [u.id, u]));
          return {
            items: state.items.map((i) => {
              const u = map.get(i.productId);
              if (!u) return i;
              return {
                ...i,
                mrp: u.mrp,
                stockStatus: u.stock_status,
              };
            }),
          };
        }),
      removeItem: (productId) =>
        set((state) => ({
          items: state.items.filter((i) => i.productId !== productId),
        })),
      clearCart: () => set({ items: [], notes: "" }),
    }),
    {
      name: "indrayani_b2b_cart",
      partialize: (state) => ({ items: state.items, notes: state.notes }),
      onRehydrateStorage: () => (state) => {
        state?.setHasHydrated(true);
      },
    }
  )
);
