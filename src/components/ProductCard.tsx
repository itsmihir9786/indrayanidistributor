"use client";

import Link from "next/link";
import { FileUp, Minus, Plus, ShoppingCart } from "lucide-react";
import { toast } from "sonner";
import { Product } from "@/types";
import { formatINR } from "@/lib/utils";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { ProductVisual } from "@/components/ProductVisual";

export function ProductCard({
  product,
  onUploadPrescription,
}: {
  product: Product;
  onUploadPrescription?: (product: Product) => void;
}) {
  const cart = useStore((s) => s.cart);
  const addToCart = useStore((s) => s.addToCart);
  const updateCartQuantity = useStore((s) => s.updateCartQuantity);
  const setCartOpen = useStore((s) => s.setCartOpen);

  const cartItem = cart.find((c) => c.productId === product.id);
  const outOfStock = product.stock <= 0;

  const handleAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const res = addToCart(product.id, 1);
    if (res.ok) {
      toast.success(res.message, {
        action: {
          label: "View Cart",
          onClick: () => setCartOpen(true),
        },
      });
    } else {
      toast.error(res.message);
    }
  };

  return (
    <div className="group flex flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-xs transition-all hover:border-teal-300 hover:shadow-md">
      <Link href={`/product/${product.id}`} className="block">
        <ProductVisual product={product} size="md" className="transition-transform group-hover:scale-[1.01]" />
      </Link>

      <div className="mt-3 flex flex-1 flex-col">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
          {product.brand}
        </span>
        <Link
          href={`/product/${product.id}`}
          className="mt-0.5 line-clamp-2 text-sm font-bold text-slate-900 hover:text-teal-700 min-h-[2.5rem]"
        >
          {product.name}
        </Link>
        <p className="mt-1 line-clamp-2 text-xs text-slate-500 min-h-[2rem]">
          {product.shortDescription}
        </p>

        {/* Price Row */}
        <div className="mt-2.5 flex items-baseline gap-2 flex-wrap">
          <span className="text-base font-extrabold text-slate-900">
            {formatINR(product.price)}
          </span>
          {product.mrp > product.price && (
            <>
              <span className="text-xs text-slate-400 line-through">
                {formatINR(product.mrp)}
              </span>
              <span className="text-xs font-semibold text-emerald-600">
                {product.discountPercent}% off
              </span>
            </>
          )}
        </div>

        {/* Stock Hint */}
        <div className="mt-1 text-[11px]">
          {outOfStock ? (
            <span className="font-semibold text-red-600">Out of stock</span>
          ) : product.stock <= 10 ? (
            <span className="font-semibold text-amber-600">
              Only {product.stock} left
            </span>
          ) : (
            <span className="text-emerald-700 font-medium">In stock</span>
          )}
        </div>

        {/* Action Button */}
        <div className="mt-3 pt-1">
          {product.prescriptionRequired ? (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="w-full border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
              onClick={() => {
                if (onUploadPrescription) {
                  onUploadPrescription(product);
                }
              }}
            >
              <FileUp className="h-3.5 w-3.5" />
              Upload Prescription
            </Button>
          ) : outOfStock ? (
            <Button type="button" size="sm" variant="outline" disabled className="w-full">
              Out of Stock
            </Button>
          ) : cartItem ? (
            <div className="flex h-8 items-center justify-between rounded-lg border border-teal-600 bg-teal-50 px-1">
              <button
                type="button"
                aria-label="Decrease quantity"
                onClick={() => updateCartQuantity(product.id, cartItem.quantity - 1)}
                className="flex h-6 w-7 items-center justify-center rounded-md text-teal-800 hover:bg-teal-100"
              >
                <Minus className="h-3.5 w-3.5" />
              </button>
              <span className="text-xs font-bold text-teal-900">
                {cartItem.quantity} in cart
              </span>
              <button
                type="button"
                aria-label="Increase quantity"
                onClick={() => updateCartQuantity(product.id, cartItem.quantity + 1)}
                disabled={cartItem.quantity >= product.stock}
                className="flex h-6 w-7 items-center justify-center rounded-md text-teal-800 hover:bg-teal-100 disabled:opacity-40"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <Button
              type="button"
              variant="accent"
              size="sm"
              className="w-full"
              onClick={handleAdd}
            >
              <ShoppingCart className="h-3.5 w-3.5" />
              Add to Cart
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
