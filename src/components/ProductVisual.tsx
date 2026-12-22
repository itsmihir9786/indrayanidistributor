"use client";

import { FileText } from "lucide-react";
import { CategoryIcon } from "@/components/CategoryIcon";
import { cn } from "@/lib/utils";
import { Product } from "@/types";

export function ProductVisual({
  product,
  size = "md",
  className,
}: {
  product: Pick<
    Product,
    | "name"
    | "brand"
    | "categorySlug"
    | "gradientFrom"
    | "gradientTo"
    | "discountPercent"
    | "prescriptionRequired"
    | "packSize"
  >;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  const iconSizes = {
    sm: "h-7 w-7",
    md: "h-12 w-12",
    lg: "h-20 w-20",
  };

  return (
    <div
      className={cn(
        "relative flex flex-col items-center justify-center overflow-hidden rounded-xl text-white select-none",
        size === "sm" && "h-16 w-16 rounded-lg",
        size === "md" && "h-40 w-full",
        size === "lg" && "h-72 sm:h-80 w-full rounded-2xl",
        className
      )}
      style={{
        background: `linear-gradient(135deg, ${product.gradientFrom}, ${product.gradientTo})`,
      }}
    >
      {/* Subtle decorative circles */}
      <div className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-white/15" />
      <div className="pointer-events-none absolute -bottom-8 -left-6 h-28 w-28 rounded-full bg-black/10" />

      <div className="relative z-10 flex flex-col items-center gap-1.5 px-3 text-center">
        <div
          className={cn(
            "flex items-center justify-center rounded-2xl bg-white/20 backdrop-blur-xs shadow-inner",
            size === "sm" && "p-2 rounded-xl",
            size === "md" && "p-3.5",
            size === "lg" && "p-6 rounded-3xl"
          )}
        >
          <CategoryIcon
            name={product.categorySlug}
            className={cn(iconSizes[size], "text-white drop-shadow-sm")}
          />
        </div>
        {size !== "sm" && (
          <span className="mt-1 rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-medium tracking-wide text-white/95 backdrop-blur-xs">
            {product.packSize}
          </span>
        )}
      </div>

      {size !== "sm" && product.discountPercent > 0 && (
        <span className="absolute left-2.5 top-2.5 z-10 rounded-md bg-emerald-600 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm">
          {product.discountPercent}% OFF
        </span>
      )}

      {size !== "sm" && product.prescriptionRequired && (
        <span className="absolute right-2.5 top-2.5 z-10 inline-flex items-center gap-1 rounded-md bg-amber-500 px-2 py-0.5 text-[11px] font-bold text-white shadow-sm">
          <FileText className="h-3 w-3" />
          Rx
        </span>
      )}
    </div>
  );
}
