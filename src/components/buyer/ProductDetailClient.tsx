"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";
import { getCategoryMeta, UNCATEGORISED_CATEGORY } from "@/lib/categories/constants";
import { useB2BCart } from "@/lib/cart/store";
import type { PublicProduct, StockStatus } from "@/lib/supabase/types";
import { formatINR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

const STOCK_BADGE: Record<StockStatus, { label: string; className: string }> = {
  in_stock: {
    label: "In Stock",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  limited: {
    label: "Limited Stock",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  out_of_stock: {
    label: "Out of Stock",
    className: "bg-red-50 text-red-700 border-red-200",
  },
};

export function ProductDetailClient({
  product,
  showRates,
  ratesRequireVerification,
}: {
  product: PublicProduct;
  showRates: boolean;
  ratesRequireVerification: boolean;
}) {
  const addItem = useB2BCart((s) => s.addItem);
  const setDrawerOpen = useB2BCart((s) => s.setDrawerOpen);
  const cartItems = useB2BCart((s) => s.items);

  const [qty, setQty] = useState(1);

  const stockMeta = STOCK_BADGE[product.stock_status] || STOCK_BADGE.in_stock;
  const inCart = cartItems.find((i) => i.productId === product.id);
  const safeCategory =
    product.category &&
    product.category.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
      ? product.category
      : null;
  const catMeta = safeCategory ? getCategoryMeta(safeCategory) : null;
  const largeImage = product.image_url || product.image_thumb_url || null;

  const handleAdd = () => {
    addItem(product, qty);
    toast.success(`Added ${product.name} (Qty: ${qty}) to order`);
  };

  return (
    <div className="mx-auto max-w-5xl px-3 sm:px-4 py-6 space-y-5">
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:text-teal-700 font-medium">
          Home
        </Link>
        <span>/</span>
        <Link href="/catalog" className="hover:text-teal-700 font-medium">
          Catalogue
        </Link>
        {safeCategory && (
          <>
            <span>/</span>
            <Link
              href={catMeta ? `/catalog?category=${encodeURIComponent(catMeta.slug)}` : "/catalog"}
              className="hover:text-teal-700 font-medium"
            >
              {safeCategory}
            </Link>
          </>
        )}
        <span>/</span>
        <span className="font-semibold text-slate-900 truncate max-w-[220px]">
          {product.name}
        </span>
      </nav>

      <Button asChild variant="outline" size="sm" className="bg-white min-h-[44px]">
        <Link
          href={catMeta ? `/catalog?category=${encodeURIComponent(catMeta.slug)}` : "/catalog"}
        >
          <ArrowLeft className="h-4 w-4 mr-1.5" />
          Back to {safeCategory || "Catalogue"}
        </Link>
      </Button>

      <div className="grid gap-6 rounded-3xl border border-slate-200 bg-white p-4 sm:p-6 shadow-xs md:grid-cols-12">
        {/* Product Large Image */}
        <div className="md:col-span-5">
          <div className="flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl border border-slate-200/80 bg-slate-50 p-4">
            {largeImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={largeImage}
                alt={product.name}
                loading="lazy"
                decoding="async"
                className="max-h-full max-w-full object-contain"
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-slate-400">
                <Package className="h-16 w-16 text-slate-300" />
                <span className="text-xs font-medium">No product photo</span>
              </div>
            )}
          </div>
        </div>

        {/* Product Info */}
        <div className="md:col-span-7 flex flex-col justify-between space-y-5">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline" className={`text-xs font-bold ${stockMeta.className}`}>
                {stockMeta.label}
              </Badge>
              {safeCategory && (
                <Badge variant="outline" className="border-teal-200 bg-teal-50 text-teal-800 text-xs">
                  {safeCategory}
                </Badge>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
              {product.name}
            </h1>

            <div className="grid grid-cols-2 gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 text-xs">
              <div>
                <p className="text-slate-500">Company</p>
                <p className="font-bold text-slate-900">{product.company || "Generic"}</p>
              </div>
              <div>
                <p className="text-slate-500">Pack / Size</p>
                <p className="font-bold text-slate-900">{product.pack || "Standard"}</p>
              </div>
              <div>
                <p className="text-slate-500">HSN Code</p>
                <p className="font-bold text-slate-900">{product.hsn || "—"}</p>
              </div>
              <div>
                <p className="text-slate-500">GST</p>
                <p className="font-bold text-slate-900">{product.gst_percent}%</p>
              </div>
            </div>

            <div className="border-t border-slate-100 pt-3">
              {showRates && product.rate !== null ? (
                product.mrp && product.rate > product.mrp ? (
                  <div>
                    <p className="text-sm font-bold text-amber-700">
                      Verify rate with distributor
                    </p>
                    <p className="text-xs text-slate-500">MRP {formatINR(product.mrp)}</p>
                  </div>
                ) : (
                  <div className="flex items-baseline gap-3">
                    <span className="text-2xl font-extrabold text-teal-700">
                      {formatINR(product.rate)}
                    </span>
                    {product.mrp && product.mrp > product.rate && (
                      <span className="text-sm text-slate-400 line-through">
                        MRP {formatINR(product.mrp)}
                      </span>
                    )}
                  </div>
                )
              ) : (
                <p className="text-sm font-semibold text-teal-700">
                  {ratesRequireVerification
                    ? "Sign in on the header or verify your shop on Cart to view trade rate"
                    : "Trade rate confirmed directly with distributor"}
                  {product.mrp ? ` (MRP ${formatINR(product.mrp)})` : ""}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <div className="flex items-center rounded-xl border border-slate-200 bg-slate-50">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Decrease quantity"
                className="flex h-11 w-10 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-l-xl"
              >
                <Minus className="h-4 w-4" />
              </button>
              <input
                type="number"
                min={1}
                max={10000}
                value={qty}
                onChange={(e) =>
                  setQty(Math.max(1, Math.min(10000, Number(e.target.value) || 1)))
                }
                aria-label="Quantity"
                className="h-11 w-16 bg-white text-center text-sm font-bold text-slate-900 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setQty((q) => Math.min(10000, q + 1))}
                aria-label="Increase quantity"
                className="flex h-11 w-10 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-r-xl"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>

            <Button
              type="button"
              disabled={
                product.stock_status === "out_of_stock" ||
                Boolean(product.mrp && product.rate !== null && product.rate > product.mrp)
              }
              onClick={handleAdd}
              className="flex-1 min-h-[44px] bg-teal-600 hover:bg-teal-700 text-sm font-bold"
            >
              {inCart ? (
                <>
                  <CheckCircle2 className="h-4 w-4 mr-1.5" />
                  Add More ({inCart.qty} in cart)
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4 mr-1.5" />
                  Add to Order
                </>
              )}
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setDrawerOpen(true)}
              className="min-h-[44px] bg-white"
            >
              <ShoppingCart className="h-4 w-4 mr-1.5" />
              View Cart
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
