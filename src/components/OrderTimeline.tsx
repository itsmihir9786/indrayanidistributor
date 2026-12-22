"use client";

import {
  Check,
  CircleX,
  Clock,
  PackageCheck,
  ShoppingBag,
  Truck,
  UserCheck,
} from "lucide-react";
import type { OrderStatus } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";

const STEPS: {
  status: OrderStatus;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
    { status: "new", label: "Order Sent", icon: ShoppingBag },
    { status: "confirmed", label: "Confirmed", icon: UserCheck },
    { status: "packed", label: "Packed", icon: PackageCheck },
    { status: "dispatched", label: "Dispatched", icon: Truck },
    { status: "delivered", label: "Delivered", icon: Check },
  ];

export function OrderTimeline({
  currentStatus,
}: {
  currentStatus: OrderStatus | string;
}) {
  const normalizedStatus = String(currentStatus).toLowerCase();
  if (normalizedStatus === "cancelled") {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 flex items-center gap-3 text-red-800">
        <CircleX className="h-5 w-5 text-red-600 shrink-0" />
        <div>
          <p className="font-bold text-sm">Order Cancelled</p>
          <p className="text-xs text-red-600">
            This order was cancelled. Please contact Indrayani Distributor for details.
          </p>
        </div>
      </div>
    );
  }

  if (normalizedStatus === "pending_approval") {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 flex items-center gap-3 text-amber-900">
        <Clock className="h-5 w-5 text-amber-600 shrink-0" />
        <div>
          <p className="font-bold text-sm">Pending Distributor Confirmation</p>
          <p className="text-xs text-amber-700">
            Your order request has been received. Indrayani Distributor will review and confirm it
            shortly.
          </p>
        </div>
      </div>
    );
  }

  const currentIndex = STEPS.findIndex((s) => s.status === normalizedStatus);

  return (
    <div className="grid grid-cols-5 gap-1 sm:gap-2">
      {STEPS.map((step, idx) => {
        const completed = idx <= currentIndex;
        const isCurrent = idx === currentIndex;
        const Icon = step.icon;

        return (
          <div key={step.status} className="flex flex-col items-center text-center">
            <div
              className={cn(
                "flex h-9 w-9 sm:h-10 sm:w-10 items-center justify-center rounded-full border-2 transition-all",
                completed
                  ? "border-teal-600 bg-teal-600 text-white shadow-sm"
                  : "border-slate-200 bg-white text-slate-400",
                isCurrent && "ring-4 ring-teal-100"
              )}
            >
              <Icon className="h-4 w-4" />
            </div>
            <span
              className={cn(
                "mt-1.5 text-[10px] sm:text-xs font-semibold leading-tight",
                completed ? "text-teal-800" : "text-slate-400"
              )}
            >
              {step.label}
            </span>
          </div>
        );
      })}
    </div>
  );
}
