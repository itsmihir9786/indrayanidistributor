"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  Clock,
  RefreshCw,
  ShoppingBag,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { GradeBadge } from "@/components/admin/GradeBadge";
import { formatDateTime, formatINR } from "@/lib/utils";
import type { NotificationLogRow } from "@/lib/supabase/types";

interface DashboardData {
  counts: {
    totalOrders: number;
    newOrders: number;
    pendingApproval: number;
    pendingRegistrations: number;
    notificationFailures: number;
  };
  actionOrders: {
    id: string;
    status: string;
    total_estimate: number;
    created_at: string;
    buyers: { id: string; name: string; grade: string | null; city: string | null } | null;
  }[];
  ordersByGrade: { grade: string; count: number; totalValue: number }[];
  topBuyers: {
    buyerId: string;
    name: string;
    grade: string | null;
    city: string | null;
    orderCount: number;
    totalValue: number;
  }[];
  notificationFailures: NotificationLogRow[];
}

export default function AdminDashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/dashboard");
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading || !data) {
    return (
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-4">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-28 rounded-2xl" />
        </div>
        <Skeleton className="h-72 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Distributor Dashboard</h1>
          <p className="text-sm text-slate-500">
            Overview of new &amp; pending-approval orders, buyer grades, and delivery alerts.
          </p>
        </div>
        <Button type="button" variant="outline" size="sm" onClick={loadDashboard}>
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Refresh
        </Button>
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-teal-200 bg-teal-50/40">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-teal-800">
              <span>New Orders</span>
              <ShoppingBag className="h-4 w-4 text-teal-600" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">{data.counts.newOrders}</p>
            <Link
              href="/admin/orders?status=new"
              className="mt-2 inline-flex items-center text-xs font-semibold text-teal-700 hover:underline"
            >
              View new orders <ArrowRight className="h-3 w-3 ml-1" />
            </Link>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-amber-50/40">
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-amber-900">
              <span>Pending Approval</span>
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">
              {data.counts.pendingApproval}
            </p>
            <Link
              href="/admin/orders?status=pending_approval"
              className="mt-2 inline-flex items-center text-xs font-semibold text-amber-800 hover:underline"
            >
              Review approvals <ArrowRight className="h-3 w-3 ml-1" />
            </Link>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Registration Requests</span>
              <Users className="h-4 w-4 text-teal-600" />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">
              {data.counts.pendingRegistrations}
            </p>
            <Link
              href="/admin/buyers?tab=registrations"
              className="mt-2 inline-flex items-center text-xs font-semibold text-teal-700 hover:underline"
            >
              Review buyers <ArrowRight className="h-3 w-3 ml-1" />
            </Link>
          </CardContent>
        </Card>

        <Card className={data.counts.notificationFailures > 0 ? "border-red-200 bg-red-50/40" : ""}>
          <CardContent className="pt-5">
            <div className="flex items-center justify-between text-xs font-semibold text-slate-600">
              <span>Notification Failures</span>
              <AlertTriangle
                className={`h-4 w-4 ${data.counts.notificationFailures > 0 ? "text-red-600" : "text-slate-400"
                  }`}
              />
            </div>
            <p className="mt-2 text-3xl font-extrabold text-slate-900">
              {data.counts.notificationFailures}
            </p>
            <span className="mt-2 block text-xs text-slate-500">Email &amp; WhatsApp logs</span>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* New & Pending Approval Orders */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">New &amp; Pending-Approval Orders</CardTitle>
            <Link href="/admin/orders" className="text-xs font-semibold text-teal-700 hover:underline">
              All Orders →
            </Link>
          </CardHeader>
          <CardContent>
            {data.actionOrders.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No orders waiting for action.</p>
            ) : (
              <div className="divide-y">
                {data.actionOrders.map((o) => (
                  <Link
                    key={o.id}
                    href={`/admin/orders/${encodeURIComponent(o.id)}`}
                    className="flex items-center justify-between gap-3 py-3 hover:bg-slate-50 rounded-lg px-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-extrabold text-slate-900">{o.id}</span>
                        <Badge
                          variant="outline"
                          className={
                            o.status === "pending_approval"
                              ? "border-amber-300 bg-amber-50 text-amber-900 text-[10px]"
                              : "border-teal-300 bg-teal-50 text-teal-800 text-[10px]"
                          }
                        >
                          {o.status === "pending_approval" ? "Pending Approval" : "New"}
                        </Badge>
                        <GradeBadge grade={o.buyers?.grade} />
                      </div>
                      <p className="truncate text-xs font-medium text-slate-700 mt-0.5">
                        {o.buyers?.name || "Unknown Buyer"}
                        {o.buyers?.city ? ` · ${o.buyers.city}` : ""}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-bold text-slate-900">
                        {formatINR(Number(o.total_estimate || 0))}
                      </p>
                      <p className="text-[11px] text-slate-400">
                        {formatDateTime(o.created_at).split(",")[0]}
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Orders by Grade */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Orders by Buyer Grade (Internal)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {data.ordersByGrade.map((g) => (
              <div
                key={g.grade}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <GradeBadge grade={g.grade === "Ungraded" ? null : g.grade} />
                  <span className="font-semibold text-slate-700">{g.count} orders</span>
                </div>
                <span className="font-bold text-slate-900">{formatINR(g.totalValue)}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Top Buyers */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Top Buyers</CardTitle>
          </CardHeader>
          <CardContent>
            {data.topBuyers.length === 0 ? (
              <p className="text-xs text-slate-500 py-4">No orders placed yet.</p>
            ) : (
              <div className="divide-y">
                {data.topBuyers.map((b) => (
                  <div key={b.buyerId} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="min-w-0 pr-3">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-bold text-slate-900">{b.name}</span>
                        <GradeBadge grade={b.grade} />
                      </div>
                      <p className="text-slate-500">
                        {b.orderCount} orders{b.city ? ` · ${b.city}` : ""}
                      </p>
                    </div>
                    <span className="font-extrabold text-teal-800 shrink-0">
                      {formatINR(b.totalValue)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Recent Notification Failures */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Recent Notification Failures</CardTitle>
          </CardHeader>
          <CardContent>
            {data.notificationFailures.length === 0 ? (
              <p className="text-xs text-emerald-700 py-4">
                No failed email or WhatsApp notifications.
              </p>
            ) : (
              <div className="space-y-2.5">
                {data.notificationFailures.map((nf) => (
                  <div
                    key={nf.id}
                    className="rounded-xl border border-red-200 bg-red-50/70 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between font-bold text-red-900">
                      <span>
                        {nf.channel.toUpperCase()} → {nf.recipient}
                        {nf.order_id ? ` (${nf.order_id})` : ""}
                      </span>
                      <span>{nf.attempts} attempt(s)</span>
                    </div>
                    <p className="text-red-700">{nf.error_message || "Delivery failed"}</p>
                    <p className="text-[10px] text-red-500">{formatDateTime(nf.created_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
