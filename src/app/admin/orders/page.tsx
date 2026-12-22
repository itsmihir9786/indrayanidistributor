"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, RefreshCw, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { GradeBadge } from "@/components/admin/GradeBadge";
import { formatDateTime, formatINR } from "@/lib/utils";
import type { OrderStatus } from "@/lib/supabase/types";

interface AdminOrderRow {
  id: string;
  status: OrderStatus;
  total_estimate: number;
  notes: string | null;
  created_at: string;
  buyers: {
    id: string;
    name: string;
    type: string;
    grade: string | null;
    phone: string | null;
    city: string | null;
  } | null;
  order_items: { id: string }[];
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

function AdminOrdersContent() {
  const searchParams = useSearchParams();
  const [orders, setOrders] = useState<AdminOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState(searchParams.get("status") || "");
  const [gradeFilter, setGradeFilter] = useState("");
  const [q, setQ] = useState("");

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams();
      if (statusFilter) sp.set("status", statusFilter);
      if (gradeFilter) sp.set("grade", gradeFilter);
      if (q.trim()) sp.set("q", q.trim());

      const res = await fetch(`/api/admin/orders?${sp.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setOrders(data.orders || []);
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, gradeFilter, q]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const handleQuickStatus = async (orderId: string, nextStatus: OrderStatus) => {
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: nextStatus }),
    });
    if (!res.ok) {
      toast.error("Failed to update order status");
      return;
    }
    toast.success(`${orderId} updated to ${nextStatus.replace("_", " ")}`);
    setOrders((prev) =>
      prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o))
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Orders</h1>
          <p className="text-sm text-slate-500">
            Filter by status or internal buyer grade, update progress, and open printable sheets.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={loadOrders}>
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="grid gap-3 sm:grid-cols-4 bg-white p-4 rounded-2xl border border-slate-200">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search order ID (IND-0001), buyer name, or phone..."
            className="pl-9 text-xs"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
        >
          <option value="">All Statuses</option>
          {STATUS_OPTIONS.map((s) => (
            <option key={s} value={s}>
              {s.replace("_", " ").toUpperCase()}
            </option>
          ))}
        </select>
        <select
          value={gradeFilter}
          onChange={(e) => setGradeFilter(e.target.value)}
          className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
        >
          <option value="">All Grades</option>
          {["A", "B", "C", "D", "E", "F"].map((g) => (
            <option key={g} value={g}>
              Grade {g}
            </option>
          ))}
          <option value="ungraded">Ungraded</option>
        </select>
      </div>

      {/* Orders Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-4 space-y-3">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : orders.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">No orders matched your filters.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left text-slate-600 border-b">
              <tr>
                <th className="p-3">Order</th>
                <th className="p-3">Buyer</th>
                <th className="p-3">Grade</th>
                <th className="p-3">Items</th>
                <th className="p-3">Estimate</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((o) => (
                <tr key={o.id} className="hover:bg-slate-50/70">
                  <td className="p-3 whitespace-nowrap">
                    <Link
                      href={`/admin/orders/${encodeURIComponent(o.id)}`}
                      className="font-extrabold text-teal-700 hover:underline"
                    >
                      {o.id}
                    </Link>
                    <p className="text-[11px] text-slate-400">
                      {formatDateTime(o.created_at)}
                    </p>
                  </td>
                  <td className="p-3">
                    <p className="font-bold text-slate-900">{o.buyers?.name || "—"}</p>
                    <p className="text-[11px] text-slate-500">
                      {[o.buyers?.city, o.buyers?.phone].filter(Boolean).join(" · ")}
                    </p>
                  </td>
                  <td className="p-3">
                    <GradeBadge grade={o.buyers?.grade} />
                  </td>
                  <td className="p-3">
                    <Badge variant="outline">{o.order_items?.length || 0} items</Badge>
                  </td>
                  <td className="p-3 font-extrabold text-slate-900">
                    {formatINR(Number(o.total_estimate || 0))}
                  </td>
                  <td className="p-3">
                    <select
                      value={o.status}
                      onChange={(e) => handleQuickStatus(o.id, e.target.value as OrderStatus)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold"
                    >
                      {STATUS_OPTIONS.map((s) => (
                        <option key={s} value={s}>
                          {s.replace("_", " ")}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <Button asChild size="sm" variant="outline" className="h-8 text-xs">
                      <Link href={`/admin/orders/${encodeURIComponent(o.id)}`}>
                        <Eye className="h-3.5 w-3.5 mr-1" />
                        Open
                      </Link>
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

export default function AdminOrdersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
      <AdminOrdersContent />
    </Suspense>
  );
}
