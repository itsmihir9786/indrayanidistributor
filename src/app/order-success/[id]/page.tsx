"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { CheckCircle2, Clock, MessageCircle, Package, PhoneCall } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { OrderTimeline } from "@/components/OrderTimeline";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import { formatDateTime, formatINR } from "@/lib/utils";
import type { SafeOrderView } from "@/lib/orders/create-order";

export default function OrderSuccessPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id;

  const [order, setOrder] = useState<SafeOrderView | null>(null);
  const [whatsappOrderUrl, setWhatsappOrderUrl] = useState<string | null>(null);
  const [whatsappDisplay, setWhatsappDisplay] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!orderId) return;
    fetch(`/api/orders/${encodeURIComponent(orderId)}`)
      .then(async (r) => {
        const data = await r.json();
        if (!r.ok) {
          setErrorMsg(
            sanitizeClientErrorMessage(data.error, "Unable to load order details right now.")
          );
          return;
        }
        setOrder(data.order);
        setWhatsappOrderUrl(data.whatsappOrderUrl || null);
        setWhatsappDisplay(data.whatsappDisplay || null);
      })
      .catch(() => setErrorMsg("Network error loading order."))
      .finally(() => setLoading(false));
  }, [orderId]);

  if (loading) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10 space-y-4">
        <Skeleton className="h-40 w-full rounded-2xl" />
        <Skeleton className="h-48 w-full rounded-2xl" />
      </div>
    );
  }

  if (errorMsg || !order) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Order Status</h1>
        <p className="text-sm text-slate-600">{errorMsg || "Order not found."}</p>
        <Button asChild className="min-h-[44px]">
          <Link href="/my-orders">Go to My Orders</Link>
        </Button>
      </div>
    );
  }

  const isPendingApproval = order.status === "pending_approval";

  return (
    <div className="mx-auto max-w-3xl px-3 sm:px-4 py-8 space-y-6">
      <Card className="border-emerald-200 bg-gradient-to-b from-emerald-50/70 to-white">
        <CardContent className="pt-6 text-center space-y-3">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
            {isPendingApproval ? (
              <Clock className="h-8 w-8 text-amber-600" />
            ) : (
              <CheckCircle2 className="h-8 w-8" />
            )}
          </div>
          <div>
            <Badge variant="outline" className="mb-2 border-teal-200 bg-teal-50 text-teal-800">
              Order Number: {order.id}
            </Badge>
            <h1 className="text-2xl font-extrabold text-slate-900">
              {isPendingApproval
                ? "Order Request Received (Pending Confirmation)"
                : "Order Request Placed Successfully!"}
            </h1>
            <p className="mx-auto mt-2 max-w-lg text-sm text-slate-600">
              Indrayani Distributor has received your order request and will contact you shortly to
              confirm availability and arrange payment directly.
            </p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-xl border border-teal-200 bg-white px-4 py-2 text-xs font-semibold text-teal-800">
            <PhoneCall className="h-4 w-4 text-teal-600 shrink-0" />
            Direct Payment Mode — No online payment was charged
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Live Order Status</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <OrderTimeline currentStatus={order.status} />
          <p className="text-xs text-slate-500">Placed on {formatDateTime(order.created_at)}</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Items Requested ({order.items.length})</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="divide-y">
            {order.items.map((it) => (
              <div key={it.id} className="flex items-center justify-between py-2.5 text-sm">
                <div>
                  <p className="font-semibold text-slate-900">{it.product_name_snapshot}</p>
                  <p className="text-xs text-slate-500">
                    Qty: {it.qty}
                    {it.pack_snapshot ? ` · Pack: ${it.pack_snapshot}` : ""} · GST{" "}
                    {it.gst_percent_snapshot}%
                  </p>
                </div>
                <div className="font-bold text-slate-900">
                  {it.rate_snapshot !== null ? formatINR(it.rate_snapshot * it.qty) : "—"}
                </div>
              </div>
            ))}
          </div>

          {order.notes && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700">
              <strong>Notes:</strong> {order.notes}
            </div>
          )}

          {order.total_estimate !== null ? (
            <div className="border-t pt-3 space-y-1.5 text-sm">
              {order.subtotal_estimate !== null && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Subtotal (Excl. GST)</span>
                  <span className="font-semibold">{formatINR(order.subtotal_estimate)}</span>
                </div>
              )}
              {order.gst_estimate !== null && (
                <div className="flex items-center justify-between text-slate-600">
                  <span>Estimated GST</span>
                  <span className="font-semibold">{formatINR(order.gst_estimate)}</span>
                </div>
              )}
              <div className="flex items-center justify-between border-t pt-2 font-extrabold text-slate-900 text-base">
                <span>Estimated Total (Incl. GST)</span>
                <span>{formatINR(order.total_estimate)}</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between border-t pt-3 font-extrabold text-slate-900">
              <span>Estimated Total</span>
              <span>On confirmation</span>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap justify-center gap-3">
        {whatsappOrderUrl && (
          <Button asChild className="min-h-[44px] bg-emerald-600 hover:bg-emerald-700 text-white">
            <a href={whatsappOrderUrl} target="_blank" rel="noopener noreferrer">
              <MessageCircle className="h-4 w-4 mr-1.5" />
              Send Order on WhatsApp{whatsappDisplay ? ` (${whatsappDisplay})` : ""}
            </a>
          </Button>
        )}
        <Button asChild variant="outline" className="min-h-[44px]">
          <Link href="/catalog">Order More Products</Link>
        </Button>
        <Button asChild className="min-h-[44px] bg-teal-600 hover:bg-teal-700">
          <Link href="/my-orders">
            <Package className="h-4 w-4 mr-1.5" />
            View All My Orders
          </Link>
        </Button>
      </div>
    </div>
  );
}
