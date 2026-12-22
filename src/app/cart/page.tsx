"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogOut,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { computeCartTotals, useB2BCart } from "@/lib/cart/store";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import { formatINR } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import {
  BuyerVerifyFlow,
  broadcastBuyerSessionChange,
  type VerifiedBuyerInfo,
} from "@/components/buyer/BuyerVerifyFlow";

export default function CartPage() {
  const router = useRouter();
  const items = useB2BCart((s) => s.items);
  const notes = useB2BCart((s) => s.notes);
  const setNotes = useB2BCart((s) => s.setNotes);
  const updateQty = useB2BCart((s) => s.updateQty);
  const applyProductUpdates = useB2BCart((s) => s.applyProductUpdates);
  const removeItem = useB2BCart((s) => s.removeItem);
  const clearCart = useB2BCart((s) => s.clearCart);
  const hasHydrated = useB2BCart((s) => s.hasHydrated);

  const [buyer, setBuyer] = useState<VerifiedBuyerInfo | null>(null);
  const [requireVerification, setRequireVerification] = useState(true);
  const [sessionChecked, setSessionChecked] = useState(false);
  const [showIdentifyStep, setShowIdentifyStep] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [blockedMsg, setBlockedMsg] = useState<string | null>(null);
  const [problemIds, setProblemIds] = useState<string[]>([]);

  const syncCartRates = useCallback(async () => {
    const productIds = useB2BCart.getState().items.map((i) => i.productId);
    if (productIds.length === 0) return;
    try {
      const res = await fetch("/api/products/rates", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ productIds }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.items)) {
        applyProductUpdates(data.items);
      }
    } catch {
      // Ignore transient rate sync failure
    }
  }, [applyProductUpdates]);

  useEffect(() => {
    fetch("/api/buyers/session")
      .then((r) => r.json())
      .then((data) => {
        if (data.authenticated && data.buyer) {
          setBuyer(data.buyer);
          syncCartRates();
        } else {
          setBuyer(null);
        }
        if (typeof data.settings?.requirePhoneVerification === "boolean") {
          setRequireVerification(data.settings.requirePhoneVerification);
        }
      })
      .catch(() => {})
      .finally(() => setSessionChecked(true));

    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<VerifiedBuyerInfo | null>).detail ?? null;
      setBuyer(detail);
      if (detail) {
        setShowIdentifyStep(false);
        syncCartRates();
      }
    };
    window.addEventListener("indrayani:buyer-updated", onUpdated);
    return () => window.removeEventListener("indrayani:buyer-updated", onUpdated);
  }, [syncCartRates]);

  if (!hasHydrated) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12 text-center text-sm text-slate-500">
        Loading order cart...
      </div>
    );
  }

  const { hasVisibleRates, subtotalEstimate, gstEstimate, totalEstimate } =
    computeCartTotals(items);

  const handlePlaceOrder = async () => {
    if (!buyer) {
      setShowIdentifyStep(true);
      return;
    }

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
        setBuyer(null);
        broadcastBuyerSessionChange(null);
        setShowIdentifyStep(true);
        toast.info("Your verification session expired. Please verify your shop below.");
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
        toast.error(sanitizeClientErrorMessage(data.error, "Failed to place order."));
        return;
      }

      clearCart();
      toast.success(`Order ${data.order.id} submitted!`);
      router.push(`/order-success/${encodeURIComponent(data.order.id)}`);
    } catch {
      toast.error("Network error placing order. Please try again.");
    } finally {
      setPlacing(false);
    }
  };

  const handleLogoutBuyer = async () => {
    await fetch("/api/buyers/logout", { method: "POST" });
    setBuyer(null);
    broadcastBuyerSessionChange(null);
    setShowIdentifyStep(true);
    toast.info("Switched buyer account");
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
    <div className="mx-auto max-w-5xl px-3 sm:px-4 py-8 space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Your Order Request</h1>
          <p className="text-sm text-slate-500">
            Review items and quantities. No online payment — Indrayani Distributor settles payment
            directly.
          </p>
        </div>
        <Button asChild variant="outline" className="min-h-[44px]">
          <Link href="/catalog">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Add More Items
          </Link>
        </Button>
      </div>

      {blockedMsg && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Action Required Before Placing Order</p>
              <p className="text-xs sm:text-sm mt-0.5">{blockedMsg}</p>
            </div>
          </div>
          {problemIds.length > 0 && (
            <Button
              type="button"
              variant="outline"
              onClick={handleRemoveFlagged}
              className="min-h-[44px] bg-white border-amber-300 text-xs font-semibold"
            >
              Remove Flagged Item(s) from Cart
            </Button>
          )}
        </div>
      )}

      {items.length === 0 ? (
        <Card className="py-12 text-center">
          <CardContent className="space-y-4">
            <ShoppingBag className="mx-auto h-12 w-12 text-teal-600/60" />
            <div>
              <h2 className="text-lg font-bold text-slate-900">Your order cart is empty</h2>
              <p className="text-sm text-slate-500 mt-1">
                Search medicines or surgical items in the catalogue to add them.
              </p>
            </div>
            <Button asChild className="min-h-[44px] bg-teal-600 hover:bg-teal-700">
              <Link href="/catalog">Browse Product Catalogue</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7 space-y-3">
            {items.map((item) => {
              const isFlagged = problemIds.includes(item.productId);
              const lineSub = (item.rate ?? 0) * item.qty;
              return (
                <div
                  key={item.productId}
                  className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border p-4 shadow-xs ${
                    isFlagged ? "border-red-300 bg-red-50/50" : "border-slate-200 bg-white"
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-sm sm:text-base font-bold text-slate-900">{item.name}</p>
                    <p className="text-xs text-slate-500">
                      {[item.company, item.pack].filter(Boolean).join(" · ") || "Standard Pack"} ·
                      GST {item.gstPercent}%
                    </p>
                    <p className="mt-1 text-xs font-semibold text-teal-700">
                      {item.rate !== null
                        ? `Rate: ${formatINR(item.rate)} / unit`
                        : buyer
                          ? "Rate on confirmation"
                          : "Rate unlocked after shop verification"}
                    </p>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-3">
                    <div className="flex items-center rounded-lg border border-slate-200">
                      <button
                        type="button"
                        onClick={() => updateQty(item.productId, item.qty - 1)}
                        aria-label={`Decrease quantity for ${item.name}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-600 hover:bg-slate-100"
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
                        className="w-14 text-center text-sm font-bold focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => updateQty(item.productId, item.qty + 1)}
                        aria-label={`Increase quantity for ${item.name}`}
                        className="flex min-h-[44px] min-w-[44px] items-center justify-center text-slate-600 hover:bg-slate-100"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>

                    <div className="w-24 text-right text-sm font-extrabold text-slate-900">
                      {item.rate !== null ? formatINR(lineSub) : "—"}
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
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-5 space-y-4">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Order Summary &amp; Checkout</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="cart-notes" className="text-xs font-semibold text-slate-700">
                    Order Notes (optional)
                  </label>
                  <Textarea
                    id="cart-notes"
                    rows={2}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Delivery instructions, urgent items..."
                    className="text-xs"
                  />
                </div>

                <div className="border-t pt-3 space-y-2 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>Total Items</span>
                    <span className="font-semibold">{items.length}</span>
                  </div>
                  {hasVisibleRates ? (
                    <>
                      <div className="flex justify-between text-slate-600">
                        <span>Subtotal (Excl. GST)</span>
                        <span className="font-semibold">{formatINR(subtotalEstimate)}</span>
                      </div>
                      <div className="flex justify-between text-slate-600">
                        <span>Estimated GST</span>
                        <span className="font-semibold">{formatINR(gstEstimate)}</span>
                      </div>
                      <div className="flex justify-between border-t pt-2 font-extrabold text-slate-900 text-base">
                        <span>Estimated Total (Incl. GST)</span>
                        <span>{formatINR(totalEstimate)}</span>
                      </div>
                    </>
                  ) : (
                    <div className="flex justify-between font-extrabold text-slate-900 text-base">
                      <span>Estimated Total</span>
                      <span>{buyer ? "On confirmation" : "Shown after verify"}</span>
                    </div>
                  )}
                </div>

                {/* Inline Buyer Identification & Place Order */}
                {!sessionChecked ? (
                  <div className="py-3 text-center text-xs text-slate-500">
                    Checking buyer session...
                  </div>
                ) : buyer ? (
                  <div className="space-y-3 pt-1">
                    <div className="flex items-start justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
                      <div className="flex items-start gap-2 min-w-0">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <p className="font-semibold uppercase tracking-wide text-[10px] text-emerald-700">
                            Verified Account
                          </p>
                          <p className="font-bold truncate">{buyer.name}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleLogoutBuyer}
                        className="inline-flex min-h-[36px] items-center gap-1 text-[11px] font-semibold text-teal-800 hover:text-red-700 shrink-0"
                      >
                        <LogOut className="h-3 w-3" />
                        Switch
                      </button>
                    </div>

                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs text-emerald-900 flex items-start gap-2">
                      <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>
                        Direct billing only. Final rates &amp; payment are arranged directly with
                        Indrayani Distributor.
                      </span>
                    </div>

                    <Button
                      type="button"
                      size="lg"
                      disabled={placing}
                      onClick={handlePlaceOrder}
                      className="min-h-[44px] w-full bg-teal-600 hover:bg-teal-700"
                    >
                      {placing ? (
                        <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                      ) : (
                        <ArrowRight className="h-4 w-4 mr-1.5" />
                      )}
                      Place Order
                    </Button>
                  </div>
                ) : !showIdentifyStep ? (
                  <div className="space-y-3 pt-1">
                    <div className="rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-900">
                      Press <strong>Place Order</strong> to quickly verify your registered shop or
                      hospital right here — your cart items stay safe.
                    </div>
                    <Button
                      type="button"
                      size="lg"
                      onClick={() => setShowIdentifyStep(true)}
                      className="min-h-[44px] w-full bg-teal-600 hover:bg-teal-700"
                    >
                      <ArrowRight className="h-4 w-4 mr-1.5" />
                      Place Order
                    </Button>
                  </div>
                ) : (
                  <div className="rounded-xl border border-teal-200 bg-slate-50/80 p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-extrabold uppercase tracking-wide text-teal-800">
                        Verify Your Shop to Place Order
                      </p>
                      <button
                        type="button"
                        onClick={() => setShowIdentifyStep(false)}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                    <BuyerVerifyFlow
                      autoFocusSearch
                      requireVerification={requireVerification}
                      submitLabel="Confirm & Unlock Place Order"
                      onVerified={(verified) => {
                        setBuyer(verified);
                        setShowIdentifyStep(false);
                        syncCartRates();
                        toast.success(`Verified ${verified.name}. Press Place Order to submit!`);
                      }}
                    />
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}
