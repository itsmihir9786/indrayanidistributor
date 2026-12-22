"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, MessageCircle, Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { GradeBadge } from "@/components/admin/GradeBadge";
import { formatDateTime, formatINR } from "@/lib/utils";
import type { BuyerRow, OrderItemRow, OrderStatus, AppSettingsRow } from "@/lib/supabase/types";

interface AdminOrderDetail {
  id: string;
  status: OrderStatus;
  payment_mode: string;
  notes: string | null;
  total_estimate: number;
  created_at: string;
  buyers: BuyerRow | null;
  order_items: OrderItemRow[];
}

const STATUS_OPTIONS: OrderStatus[] = [
  "new",
  "pending_approval",
  "confirmed",
  "packed",
  "dispatched",
  "delivered",
  "cancelled",
];

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params?.id;

  const [order, setOrder] = useState<AdminOrderDetail | null>(null);
  const [shop, setShop] = useState<AppSettingsRow | null>(null);
  const [demoMode, setDemoMode] = useState(false);
  const [ownerWhatsappUrl, setOwnerWhatsappUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDetail = useCallback(async () => {
    if (!orderId) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`);
      if (res.ok) {
        const data = await res.json();
        setOrder(data.order);
        setShop(data.shopSettings);
        setDemoMode(Boolean(data.demoMode));
        setOwnerWhatsappUrl(data.ownerWhatsappUrl || data.demoWhatsappUrl || null);
      }
    } finally {
      setLoading(false);
    }
  }, [orderId]);

  useEffect(() => {
    loadDetail();
  }, [loadDetail]);

  const handleStatusChange = async (nextStatus: OrderStatus) => {
    if (!order) return;
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      toast.error("Failed to update status");
      return;
    }
    const data = await res.json();
    setOrder(data.order);
    toast.success(`Order ${order.id} marked as ${nextStatus.replace("_", " ")}`);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 w-full rounded-2xl" />
        <Skeleton className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="space-y-4">
        <p className="text-sm text-slate-600">Order not found.</p>
        <Button asChild variant="outline">
          <Link href="/admin/orders">← Back to Orders</Link>
        </Button>
      </div>
    );
  }

  const buyerPhoneRaw = order.buyers?.whatsapp || order.buyers?.phone || "";
  const waDigits = buyerPhoneRaw.replace(/\D/g, "");
  const waTarget = waDigits.length === 10 ? `91${waDigits}` : waDigits;
  const waMessage = encodeURIComponent(
    `Hello ${order.buyers?.name || ""}, your order ${order.id} with ${
      shop?.shop_name || "Indrayani Distributor"
    } (Est. ${formatINR(Number(order.total_estimate || 0))}) is currently "${order.status.replace(
      "_",
      " "
    )}". Thank you!`
  );
  const waHref = waTarget ? `https://wa.me/${waTarget}?text=${waMessage}` : null;

  return (
    <div className="space-y-6">
      {/* Top Action Bar (hidden on print) */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="outline" size="sm">
            <Link href="/admin/orders">
              <ArrowLeft className="h-4 w-4 mr-1" />
              Orders
            </Link>
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">{order.id}</h1>
              <GradeBadge grade={order.buyers?.grade} />
            </div>
            <p className="text-xs text-slate-500">Placed {formatDateTime(order.created_at)}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={order.status}
            onChange={(e) => handleStatusChange(e.target.value as OrderStatus)}
            className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-xs font-bold"
          >
            {STATUS_OPTIONS.map((s) => (
              <option key={s} value={s}>
                Status: {s.replace("_", " ").toUpperCase()}
              </option>
            ))}
          </select>

          {ownerWhatsappUrl && (
            <Button asChild size="sm" className="bg-emerald-600 hover:bg-emerald-700 text-xs">
              <a href={ownerWhatsappUrl} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-4 w-4 mr-1.5" />
                Send on WhatsApp
              </a>
            </Button>
          )}

          {!demoMode && waHref && (
            <Button asChild size="sm" variant="outline" className="text-xs border-emerald-200 text-emerald-800 hover:bg-emerald-50">
              <a href={waHref} target="_blank" rel="noopener noreferrer">
                <MessageCircle className="h-4 w-4 mr-1.5" />
                Message Buyer on WhatsApp
              </a>
            </Button>
          )}

          <Button type="button" variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4 mr-1.5" />
            Print Order Sheet
          </Button>
        </div>
      </div>

      {/* Printable Order Sheet */}
      <div className="space-y-5 rounded-2xl border border-slate-200 bg-white p-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b pb-4">
          <div className="flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-print.png"
              alt="Indrayani Distributors Logo"
              width={88}
              height={50}
              className="h-12 w-auto rounded-md object-contain shrink-0"
            />
            <div>
              <h2 className="text-lg font-extrabold text-slate-900">
                {shop?.shop_name || "Indrayani Distributor"}
              </h2>
              {shop?.shop_address && <p className="text-xs text-slate-600">{shop.shop_address}</p>}
              <p className="text-xs text-slate-500">
                {[
                  shop?.shop_phone ? `Ph: ${shop.shop_phone}` : null,
                  shop?.shop_gstin ? `GSTIN: ${shop.shop_gstin}` : null,
                  shop?.shop_dlno ? `DL: ${shop.shop_dlno}` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
          </div>
          <div className="text-left sm:text-right text-xs">
            <p className="text-base font-extrabold text-slate-900">ORDER SHEET: {order.id}</p>
            <p className="text-slate-600">Date: {formatDateTime(order.created_at)}</p>
            <p className="font-semibold capitalize text-teal-700">
              Status: {order.status.replace("_", " ")} · Direct Payment
            </p>
          </div>
        </div>

        {/* Buyer Info */}
        <Card className="border-slate-200 shadow-none">
          <CardHeader className="py-3">
            <CardTitle className="text-sm flex items-center gap-2">
              Buyer Details
              <span className="no-print">
                <GradeBadge grade={order.buyers?.grade} />
              </span>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2 sm:grid-cols-2 text-xs">
            <div>
              <p className="font-bold text-sm text-slate-900">{order.buyers?.name}</p>
              <p className="text-slate-600">
                {order.buyers?.address || "—"}
                {order.buyers?.city ? `, ${order.buyers.city}` : ""}
              </p>
            </div>
            <div className="space-y-0.5 text-slate-600">
              <p>
                <strong>Phone:</strong> {order.buyers?.phone || "—"}
              </p>
              <p>
                <strong>GSTIN:</strong> {order.buyers?.gstin || "—"} ·{" "}
                <strong>DL No:</strong> {order.buyers?.drug_licence_no || "—"}
              </p>
              {order.buyers?.grade_notes && (
                <p className="no-print text-amber-800">
                  <strong>Internal Grade Notes:</strong> {order.buyers.grade_notes}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Line Items Table */}
        <div className="overflow-x-auto border rounded-xl">
          <table className="w-full text-xs">
            <thead className="bg-slate-100 text-left">
              <tr>
                <th className="p-2.5">#</th>
                <th className="p-2.5">Product</th>
                <th className="p-2.5">Pack</th>
                <th className="p-2.5 text-right">Qty</th>
                <th className="p-2.5 text-right">Rate</th>
                <th className="p-2.5 text-right">GST %</th>
                <th className="p-2.5 text-right">Line Total</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {order.order_items.map((it, idx) => (
                <tr key={it.id}>
                  <td className="p-2.5 text-slate-500">{idx + 1}</td>
                  <td className="p-2.5 font-semibold text-slate-900">
                    {it.product_name_snapshot}
                  </td>
                  <td className="p-2.5 text-slate-600">{it.pack_snapshot || "—"}</td>
                  <td className="p-2.5 text-right font-bold">{it.qty}</td>
                  <td className="p-2.5 text-right">{formatINR(Number(it.rate_snapshot))}</td>
                  <td className="p-2.5 text-right">{it.gst_percent_snapshot}%</td>
                  <td className="p-2.5 text-right font-bold">
                    {formatINR(Number(it.rate_snapshot) * it.qty)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-slate-50 font-extrabold text-sm">
                <td colSpan={6} className="p-3 text-right">
                  Total Estimate
                </td>
                <td className="p-3 text-right text-teal-800">
                  {formatINR(Number(order.total_estimate || 0))}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>

        {order.notes && (
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
            <strong>Buyer Notes:</strong> {order.notes}
          </div>
        )}
      </div>
    </div>
  );
}
