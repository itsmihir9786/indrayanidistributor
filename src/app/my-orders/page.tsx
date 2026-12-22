"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Package, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderTimeline } from "@/components/OrderTimeline";
import { BuyerVerifyFlow, type VerifiedBuyerInfo } from "@/components/buyer/BuyerVerifyFlow";
import { formatDateTime, formatINR } from "@/lib/utils";
import type { SafeOrderView } from "@/lib/orders/create-order";

const STATUS_LABELS: Record<string, string> = {
  new: "New Order",
  pending_approval: "Pending Confirmation",
  confirmed: "Confirmed",
  packed: "Packed",
  dispatched: "Dispatched",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

export default function MyOrdersPage() {
  const [orders, setOrders] = useState<SafeOrderView[]>([]);
  const [loading, setLoading] = useState(true);
  const [unverified, setUnverified] = useState(false);
  const [buyerName, setBuyerName] = useState<string | null>(null);
  const [requireVerification, setRequireVerification] = useState(true);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const sessRes = await fetch("/api/buyers/session");
      const sess = await sessRes.json();
      if (typeof sess.settings?.requirePhoneVerification === "boolean") {
        setRequireVerification(sess.settings.requirePhoneVerification);
      }
      if (!sess.authenticated) {
        setUnverified(true);
        setBuyerName(null);
        setOrders([]);
        return;
      }
      setUnverified(false);
      setBuyerName(sess.buyer?.name || null);

      const res = await fetch("/api/orders");
      if (res.status === 401) {
        setUnverified(true);
        return;
      }
      const data = await res.json();
      setOrders(data.orders || []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrders();
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<VerifiedBuyerInfo | null>).detail ?? null;
      if (detail) {
        loadOrders();
      } else {
        setUnverified(true);
        setBuyerName(null);
        setOrders([]);
      }
    };
    window.addEventListener("indrayani:buyer-updated", onUpdated);
    return () => window.removeEventListener("indrayani:buyer-updated", onUpdated);
  }, [loadOrders]);

  return (
    <div className="mx-auto max-w-5xl px-3 sm:px-4 py-8 space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">My Orders</h1>
          <p className="text-sm text-slate-500">
            {buyerName
              ? `Order history & live dispatch status for ${buyerName}`
              : "Track your B2B order requests placed with Indrayani Distributor."}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={loadOrders} className="min-h-[44px]">
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Refresh Status
        </Button>
      </div>

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      ) : unverified ? (
        <Card className="mx-auto max-w-lg">
          <CardHeader className="text-center pb-2">
            <ShieldCheck className="mx-auto h-10 w-10 text-teal-600 mb-2" />
            <CardTitle className="text-lg font-bold text-slate-900">
              Sign In to View Your Orders
            </CardTitle>
            <p className="text-xs sm:text-sm text-slate-500">
              Search your registered medical shop, hospital, or clinic and confirm with the last 4
              digits of your mobile number.
            </p>
          </CardHeader>
          <CardContent className="pt-2">
            <BuyerVerifyFlow
              requireVerification={requireVerification}
              submitLabel="Verify & View My Orders"
              onVerified={(verified) => {
                toast.success(`Signed in as ${verified.name}`);
                loadOrders();
              }}
            />
          </CardContent>
        </Card>
      ) : orders.length === 0 ? (
        <Card className="py-12 text-center">
          <CardContent className="space-y-4">
            <Package className="mx-auto h-12 w-12 text-slate-300" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">No orders placed yet</h2>
              <p className="mt-1 text-sm text-slate-500">
                Browse the product catalogue to place your first order request.
              </p>
            </div>
            <Button asChild className="min-h-[44px] bg-teal-600 hover:bg-teal-700">
              <Link href="/catalog">Browse Catalogue</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <Card key={order.id} className="overflow-hidden">
              <CardHeader className="border-b border-slate-100 bg-slate-50/70 py-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <CardTitle className="text-base font-extrabold">{order.id}</CardTitle>
                    <Badge variant="outline" className="bg-white text-teal-800 border-teal-200">
                      {STATUS_LABELS[order.status] || order.status}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-4 text-xs text-slate-500">
                    <span>{formatDateTime(order.created_at)}</span>
                    <span className="text-sm font-extrabold text-slate-900">
                      {order.total_estimate !== null
                        ? formatINR(order.total_estimate)
                        : "On confirmation"}
                    </span>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-5 space-y-4">
                <OrderTimeline currentStatus={order.status} />

                <div className="rounded-xl border border-slate-100 bg-slate-50/60 p-3 space-y-1.5 text-xs">
                  {order.items.map((it) => (
                    <div key={it.id} className="flex justify-between gap-2">
                      <span className="font-medium text-slate-800">
                        {it.product_name_snapshot} × {it.qty}
                      </span>
                      <span className="font-semibold text-slate-700">
                        {it.rate_snapshot !== null ? formatINR(it.rate_snapshot * it.qty) : "—"}
                      </span>
                    </div>
                  ))}
                  {order.notes && (
                    <p className="pt-1.5 border-t border-slate-200 text-slate-600">
                      <strong>Notes:</strong> {order.notes}
                    </p>
                  )}
                  {order.total_estimate !== null && order.gst_estimate !== null && (
                    <div className="pt-1.5 border-t border-slate-200 flex flex-wrap justify-end gap-4 text-[11px] text-slate-500">
                      {order.subtotal_estimate !== null && (
                        <span>Subtotal: {formatINR(order.subtotal_estimate)}</span>
                      )}
                      <span>GST: {formatINR(order.gst_estimate)}</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
