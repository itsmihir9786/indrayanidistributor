"use client";

import { useEffect } from "react";
import { Toaster, toast } from "sonner";
import {
  initCrossTabSync,
  subscribeToOrderUpdates,
  useStore,
} from "@/lib/store";

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const customerSession = useStore((s) => s.customerSession);

  useEffect(() => {
    initCrossTabSync();
    useStore.getState().setHasHydrated(true);
  }, []);

  useEffect(() => {
    const unsub = subscribeToOrderUpdates((order) => {
      // Notify customer tab if this order belongs to logged-in customer
      if (customerSession && order.customerPhone === customerSession.phone) {
        toast.info(`Order ${order.id} is now "${order.status}"`, {
          description: "Live update from Indrayani Distributor",
        });
      }
    });
    return unsub;
  }, [customerSession]);

  return (
    <>
      {children}
      <Toaster position="top-right" richColors closeButton />
    </>
  );
}
