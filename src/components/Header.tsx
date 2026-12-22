"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Home,
  LayoutGrid,
  LogIn,
  LogOut,
  Package,
  Search,
  ShoppingCart,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { computeCartTotals, useB2BCart } from "@/lib/cart/store";
import { cn, formatINR } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { GlobalProductSearch } from "@/components/buyer/GlobalProductSearch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  BuyerVerifyFlow,
  broadcastBuyerSessionChange,
  type VerifiedBuyerInfo,
} from "@/components/buyer/BuyerVerifyFlow";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const items = useB2BCart((s) => s.items);
  const setDrawerOpen = useB2BCart((s) => s.setDrawerOpen);
  const hasHydrated = useB2BCart((s) => s.hasHydrated);

  const [buyer, setBuyer] = useState<VerifiedBuyerInfo | null>(null);
  const [requireVerification, setRequireVerification] = useState(true);
  const [signInOpen, setSignInOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  const loadSession = () => {
    if (pathname?.startsWith("/admin")) return;
    fetch("/api/buyers/session")
      .then((r) => r.json())
      .then((data) => {
        setBuyer(data.authenticated && data.buyer ? data.buyer : null);
        if (typeof data.settings?.requirePhoneVerification === "boolean") {
          setRequireVerification(data.settings.requirePhoneVerification);
        }
      })
      .catch(() => {});
  };

  useEffect(() => {
    loadSession();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<VerifiedBuyerInfo | null>).detail ?? null;
      setBuyer(detail);
    };
    window.addEventListener("indrayani:buyer-updated", onUpdated);
    return () => window.removeEventListener("indrayani:buyer-updated", onUpdated);
  }, []);

  if (pathname?.startsWith("/admin")) return null;

  const { totalQty, hasVisibleRates, totalEstimate } = hasHydrated
    ? computeCartTotals(items)
    : { totalQty: 0, hasVisibleRates: false, totalEstimate: 0 };

  const handleLogout = async () => {
    await fetch("/api/buyers/logout", { method: "POST" });
    setBuyer(null);
    broadcastBuyerSessionChange(null);
    toast.info("Signed out of buyer account");
    router.refresh();
  };

  return (
    <>
      <header className="no-print sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-4">
          <Link
            href="/"
            aria-label="Indrayani Distributor Home"
            className="flex min-h-[44px] items-center gap-2 min-w-0"
          >
            <div className="shrink-0 overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-xs">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-header.webp"
                alt="Indrayani Distributors Logo"
                width={64}
                height={36}
                className="h-9 w-auto object-contain"
              />
            </div>
            <div className="min-w-0 leading-tight">
              <span className="block truncate text-sm sm:text-base font-extrabold tracking-tight text-slate-900">
                Indrayani Distributor
              </span>
              <span className="hidden sm:block text-[11px] font-medium text-teal-700">
                B2B Pharma &amp; Hospital Supply
              </span>
            </div>
          </Link>

          <div className="hidden md:block flex-1 max-w-md mx-2">
            <GlobalProductSearch
              size="sm"
              placeholder="Search all medicines, salts, companies..."
            />
          </div>

          <nav aria-label="Primary navigation" className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileSearchOpen((v) => !v)}
              aria-label="Toggle product search"
              aria-expanded={mobileSearchOpen}
              className="md:hidden inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 hover:text-teal-700 transition"
            >
              {mobileSearchOpen ? <X className="h-4 w-4" /> : <Search className="h-4 w-4" />}
            </button>

            <Link
              href="/catalog"
              aria-label="Product Catalogue"
              className={cn(
                "hidden sm:inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                pathname?.startsWith("/catalog") || pathname?.startsWith("/category")
                  ? "bg-teal-50 text-teal-800"
                  : "text-slate-700 hover:bg-slate-100"
              )}
            >
              <span>Catalogue</span>
            </Link>

            <Link
              href="/my-orders"
              aria-label="My Orders"
              className={cn(
                "hidden sm:inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold transition",
                pathname?.startsWith("/my-orders")
                  ? "bg-teal-50 text-teal-800"
                  : "text-slate-700 hover:bg-slate-100"
              )}
            >
              <Package className="h-4 w-4 text-teal-600" />
              <span>My Orders</span>
            </Link>

            {buyer ? (
              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                title={`Verified: ${buyer.name}`}
                aria-label={`Signed in as ${buyer.name}. Click to switch account`}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 sm:px-3 text-xs font-semibold text-emerald-800 max-w-[130px] sm:max-w-[190px] hover:bg-emerald-100 transition"
              >
                <UserCheck className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                <span className="truncate">{buyer.name}</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setSignInOpen(true)}
                aria-label="Sign in to buyer account"
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 sm:px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-teal-700 transition"
              >
                <LogIn className="h-4 w-4 text-teal-600 shrink-0" />
                <span>Sign in</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={`Open order cart (${totalQty} items)`}
              className="relative inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl bg-teal-600 px-2.5 sm:px-3 text-xs font-bold text-white shadow-sm hover:bg-teal-700 transition"
            >
              <ShoppingCart className="h-4 w-4 shrink-0" />
              <span className="hidden sm:inline">Order Cart</span>
              <span className="flex h-5 min-w-[20px] items-center justify-center rounded-full bg-white px-1.5 text-[11px] font-extrabold text-teal-700">
                {totalQty}
              </span>
            </button>
          </nav>
        </div>
        {mobileSearchOpen && (
          <div className="border-t border-slate-100 bg-slate-50/90 px-3 py-2 md:hidden">
            <GlobalProductSearch
              size="sm"
              placeholder="Search all medicines, companies..."
              onSubmitted={() => setMobileSearchOpen(false)}
            />
          </div>
        )}
      </header>

      {/* Sign in / Switch Account Dialog */}
      <Dialog open={signInOpen} onOpenChange={setSignInOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <div className="mb-1 flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-header.webp"
                alt="Indrayani Distributors"
                width={56}
                height={32}
                className="h-8 w-auto rounded-md object-contain"
              />
              <DialogTitle>Buyer Account Sign In</DialogTitle>
            </div>
            <DialogDescription>
              Find your registered medical shop, hospital, or clinic to unlock trade rates and
              track orders (session stays active for 12 hours).
            </DialogDescription>
          </DialogHeader>

          {buyer && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
              <div className="min-w-0">
                <p className="font-bold uppercase tracking-wide text-emerald-700">Signed in as</p>
                <p className="font-extrabold text-slate-900 truncate">{buyer.name}</p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleLogout}
                className="min-h-[44px] shrink-0 border-emerald-300 bg-white text-red-700 hover:bg-red-50"
              >
                <LogOut className="h-3.5 w-3.5 mr-1.5" />
                Sign out
              </Button>
            </div>
          )}

          <BuyerVerifyFlow
            autoFocusSearch
            requireVerification={requireVerification}
            submitLabel="Verify & Sign In"
            onVerified={(verified) => {
              setBuyer(verified);
              setSignInOpen(false);
              toast.success(`Signed in as ${verified.name}`);
              router.refresh();
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Mobile Sticky Bottom Navigation Bar (<640px) */}
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 backdrop-blur-md shadow-[0_-2px_10px_rgba(15,23,42,0.06)] sm:hidden"
      >
        <div className="grid grid-cols-4">
          <Link
            href="/"
            aria-label="Home"
            className={cn(
              "flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition",
              pathname === "/" ? "text-teal-700 bg-teal-50/70" : "text-slate-600 hover:bg-slate-50"
            )}
          >
            <Home className="h-4 w-4" />
            <span>Home</span>
          </Link>

          <Link
            href="/catalog"
            aria-label="Product Catalogue"
            className={cn(
              "flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition",
              pathname?.startsWith("/catalog") || pathname?.startsWith("/category")
                ? "text-teal-700 bg-teal-50/70"
                : "text-slate-600 hover:bg-slate-50"
            )}
          >
            <LayoutGrid className="h-4 w-4" />
            <span>Catalogue</span>
          </Link>

          <Link
            href="/my-orders"
            aria-label="My Orders"
            className={cn(
              "flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition",
              pathname?.startsWith("/my-orders")
                ? "text-teal-700 bg-teal-50/70"
                : "text-slate-600 hover:bg-slate-50"
            )}
          >
            <Package className="h-4 w-4" />
            <span>My Orders</span>
          </Link>

          <Link
            href="/cart"
            aria-label={`Cart (${totalQty} items)`}
            className={cn(
              "relative flex min-h-[56px] flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold transition",
              pathname?.startsWith("/cart")
                ? "text-teal-700 bg-teal-50/70"
                : "text-teal-800 bg-teal-50/30 hover:bg-teal-50"
            )}
          >
            <div className="relative flex items-center">
              <ShoppingCart className="h-4 w-4" />
              <span className="ml-1 inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-teal-600 px-1 text-[10px] font-extrabold text-white">
                {totalQty}
              </span>
            </div>
            <span className="truncate max-w-full">
              {totalQty > 0 && hasVisibleRates ? formatINR(totalEstimate) : "Cart"}
            </span>
          </Link>
        </div>
      </nav>
    </>
  );
}
