"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { computeCartTotals, useB2BCart } from "@/lib/cart/store";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import { formatINR } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export function CartDrawer() {
  const router = useRouter();
  const isOpen = useB2BCart((s) => s.isDrawerOpen);
  const setDrawerOpen = useB2BCart((s) => s.setDrawerOpen);
  const items = useB2BCart((s) => s.items);
  const notes = useB2BCart((s) => s.notes);
  const setNotes = useB2BCart((s) => s.setNotes);
  const updateQty = useB2BCart((s) => s.updateQty);
  const removeItem = useB2BCart((s) => s.removeItem);
  const clearCart = useB2BCart((s) => s.clearCart);

  const [placing, setPlacing] = useState(false);
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);
  const [problemIds, setProblemIds] = useState<string[]>([]);

  if (!isOpen) return null;

  const { totalQty, hasVisibleRates, subtotalEstimate, gstEstimate, totalEstimate } =
    computeCartTotals(items);

  const handlePlaceOrder = async () => {
    setPlacing(true);
    setBlockedMsg(null);
    setProblemIds([]);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, qty: i.qty })),
          notes,
        }),
      });
      const data = await res.json();

      if (res.status === 401) {
        toast.info("Please identify and verify your shop on the cart page to place your order.");
        setDrawerOpen(false);
        router.push("/cart");
        return;
      }

      if (res.status === 409) {
        const flagged: string[] = [
          ...((data.outOfStockItems as { productId: string }[] | undefined) || []),
          ...((data.rateViolationItems as { productId: string }[] | undefined) || []),
        ].map((x) => x.productId);
        setProblemIds(flagged);
        setBlockedMsg(
          sanitizeClientErrorMessage(
            data.error,
            "One or more items in your cart require attention before ordering."
          )
        );
        return;
      }

      if (data.blocked) {
        setBlockedMsg(data.error || "Please contact the distributor to place an order.");
        return;
      }

      if (!res.ok) {
        toast.error(sanitizeClientErrorMessage(data.error, "Unable to place order."));
        return;
      }

      clearCart();
      setDrawerOpen(false);
      toast.success(`Order ${data.order.id} submitted!`);
      router.push(`/order-success/${encodeURIComponent(data.order.id)}`);
    } catch {
      toast.error("Network error placing order. Please try again.");
    } finally {
      setPlacing(false);
    }
  };

  const handleRemoveFlagged = () => {
    for (const pid of problemIds) {
      removeItem(pid);
    }
    setProblemIds([]);
    setBlockedMsg(null);
    toast.success("Removed unavailable items from cart.");
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs"
        onClick={() => setDrawerOpen(false)}
      />
      <aside className="relative z-10 flex h-full w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-5 w-5 text-teal-600" />
            <h2 className="text-base sm:text-lg font-bold text-slate-900">
              Order Cart ({items.length} items · {totalQty} qty)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full text-slate-500 hover:bg-slate-100"
            aria-label="Close order cart"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="border-b border-slate-100 bg-teal-50/70 px-5 py-2.5 text-xs text-teal-900 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0" />
          <span>Direct billing with Indrayani Distributor — no online payment required.</span>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {blockedMsg && (
            <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 space-y-2">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Action Required</p>
                  <p>{blockedMsg}</p>
                </div>
              </div>
              {problemIds.length > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleRemoveFlagged}
                  className="min-h-[44px] w-full bg-white border-amber-300 text-xs font-semibold"
                >
                  Remove Flagged Item(s)
                </Button>
              )}
            </div>
          )}

          {items.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <div className="flex h-16 w-16 items-center justify-center rounded-full bg-teal-50 text-teal-600">
                <ShoppingBag className="h-8 w-8" />
              </div>
              <h3 className="mt-4 text-base font-bold text-slate-900">Your order list is empty</h3>
              <p className="mt-1 max-w-xs text-sm text-slate-500">
                Browse medicines, injections, and surgical products to build your order request.
              </p>
              <Button asChild className="mt-5 min-h-[44px]" onClick={() => setDrawerOpen(false)}>
                <Link href="/catalog">Browse Catalogue</Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((item) => {
                const isFlagged = problemIds.includes(item.productId);
                return (
                  <div
                    key={item.productId}
                    className={`rounded-xl border p-3 space-y-2 ${
                      isFlagged ? "border-red-300 bg-red-50/50" : "border-slate-200"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 leading-snug">
                          {item.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {[item.company, item.pack].filter(Boolean).join(" · ") || "Standard Pack"}{" "}
                          · GST {item.gstPercent}%
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeItem(item.productId)}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-400 hover:text-red-600"
                        aria-label={`Remove ${item.name}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      <div className="text-xs">
                        {item.rate !== null ? (
                          <span className="font-bold text-slate-900">
                            {formatINR(item.rate * item.qty)}{" "}
                            <span className="font-normal text-slate-500">
                              ({formatINR(item.rate)} × {item.qty})
                            </span>
                          </span>
                        ) : (
                          <span className="font-medium text-teal-700">Rate on confirmation</span>
                        )}
                      </div>

                      <div className="flex items-center rounded-lg border border-slate-200">
                        <button
                          type="button"
                          onClick={() => updateQty(item.productId, item.qty - 1)}
                          className="flex min-h-[44px] min-w-[40px] items-center justify-center text-slate-600 hover:bg-slate-100"
                          aria-label={`Decrease quantity for ${item.name}`}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </button>
                        <input
                          type="number"
                          min={1}
                          max={10000}
                          value={item.qty}
                          onChange={(e) => updateQty(item.productId, Number(e.target.value) || 1)}
                          aria-label={`Quantity for ${item.name}`}
                          className="w-12 text-center text-xs font-bold focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateQty(item.productId, item.qty + 1)}
                          className="flex min-h-[44px] min-w-[40px] items-center justify-center text-slate-600 hover:bg-slate-100"
                          aria-label={`Increase quantity for ${item.name}`}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="pt-2 space-y-1">
                <label htmlFor="drawer-notes" className="text-xs font-semibold text-slate-700">
                  Order Notes / Delivery Instructions (optional)
                </label>
                <Textarea
                  id="drawer-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Urgent requirement, delivery timing, batch preference..."
                  className="text-xs"
                />
              </div>
            </div>
          )}
        </div>

        {items.length > 0 && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-4 space-y-3">
            {hasVisibleRates ? (
              <div className="space-y-1 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal (Excl. GST)</span>
                  <span className="font-semibold">{formatINR(subtotalEstimate)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Estimated GST</span>
                  <span className="font-semibold">{formatINR(gstEstimate)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-extrabold text-slate-900">
                  <span>Estimated Total (Incl. GST)</span>
                  <span>{formatINR(totalEstimate)}</span>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between text-sm font-extrabold text-slate-900">
                <span>Estimated Total</span>
                <span>On confirmation</span>
              </div>
            )}

            <p className="text-[11px] text-slate-500">
              Final bill rates &amp; GST are confirmed by Indrayani Distributor before dispatch.
            </p>

            <div className="grid grid-cols-2 gap-2">
              <Button
                asChild
                variant="outline"
                className="min-h-[44px]"
                onClick={() => setDrawerOpen(false)}
              >
                <Link href="/cart">Review Full Cart</Link>
              </Button>
              <Button
                type="button"
                onClick={handlePlaceOrder}
                disabled={placing}
                className="min-h-[44px] bg-teal-600 hover:bg-teal-700"
              >
                {placing ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1" />
                ) : (
                  <ArrowRight className="h-4 w-4 mr-1" />
                )}
                Place Order
              </Button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
