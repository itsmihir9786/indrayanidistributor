import Link from "next/link";
import {
  ArrowRight,
  Building2,
  ClipboardCheck,
  Clock,
  FileBadge2,
  PackageCheck,
  ShieldCheck,
  ShoppingCart,
  Truck,
} from "lucide-react";
import { CategoryTileGrid } from "@/components/buyer/CategoryTileGrid";
import { GlobalProductSearch } from "@/components/buyer/GlobalProductSearch";
import { Button } from "@/components/ui/button";
import { getPublicCategoryCounts } from "@/lib/categories/counts";
import {
  BUSINESS_PLACEHOLDERS,
  getPublicAppSettings,
  resolveSettingOrPlaceholder,
} from "@/lib/settings/public";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const [settings, categoryTiles] = await Promise.all([
    getPublicAppSettings(),
    getPublicCategoryCounts(),
  ]);
  const dlno = resolveSettingOrPlaceholder(settings.shopDlno, BUSINESS_PLACEHOLDERS.shopDlno);
  const gstin = resolveSettingOrPlaceholder(settings.shopGstin, BUSINESS_PLACEHOLDERS.shopGstin);
  const areas = resolveSettingOrPlaceholder(
    settings.deliveryAreas,
    BUSINESS_PLACEHOLDERS.deliveryAreas
  );
  const cutoff = resolveSettingOrPlaceholder(
    settings.dispatchCutoff,
    BUSINESS_PLACEHOLDERS.dispatchCutoff
  );

  return (
    <div className="bg-gradient-to-b from-teal-50/55 via-transparent to-slate-50/40">
      {/* Open B2B Storefront Hero */}
      <section className="mx-auto max-w-5xl px-4 pt-10 pb-12 sm:pt-16 sm:pb-16">
        <div className="text-center space-y-3 mb-8">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-white px-3.5 py-1 text-xs font-bold text-teal-700 shadow-xs">
            <Building2 className="h-3.5 w-3.5" />
            B2B Pharma &amp; Surgical Wholesale Portal
          </span>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-slate-900">
            {settings.shopName}
          </h1>
          <p className="mx-auto max-w-2xl text-sm sm:text-base text-slate-600">
            Browse 4,200+ medicines, injections, and surgical products freely. Add items to your
            order cart right away — verify your shop or hospital only when you place your order.
          </p>
        </div>

        {/* Direct Catalogue Search Bar (no login required) */}
        <div className="mx-auto max-w-2xl space-y-4">
          <GlobalProductSearch
            size="hero"
            showSubmitButton
            placeholder="Search medicine, injection, salt, or company..."
          />

          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button asChild variant="outline" className="min-h-[44px] bg-white">
              <Link href="/catalog">Choose a Category</Link>
            </Button>
            <Button asChild variant="ghost" className="min-h-[44px] text-teal-800 hover:bg-teal-50">
              <Link href="/cart">
                <ShoppingCart className="h-4 w-4 mr-1.5" />
                Go to Order Cart
              </Link>
            </Button>
          </div>
        </div>

        {/* Wholesale Trust Strip */}
        <div className="mt-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
          <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
            <p className="font-bold text-slate-900 flex items-center gap-1.5">
              <FileBadge2 className="h-4 w-4 text-teal-600 shrink-0" />
              Drug Licence (20B/21B)
            </p>
            <p className={dlno.isPlaceholder ? "text-amber-700" : "text-slate-600"}>{dlno.value}</p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
            <p className="font-bold text-slate-900 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              GSTIN
            </p>
            <p className={gstin.isPlaceholder ? "text-amber-700" : "text-slate-600"}>
              {gstin.value}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
            <p className="font-bold text-slate-900 flex items-center gap-1.5">
              <Truck className="h-4 w-4 text-teal-600 shrink-0" />
              Delivery Coverage
            </p>
            <p className={areas.isPlaceholder ? "text-amber-700" : "text-slate-600"}>
              {areas.value}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-1">
            <p className="font-bold text-slate-900 flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-teal-600 shrink-0" />
              Dispatch Cut-off
            </p>
            <p className={cutoff.isPlaceholder ? "text-amber-700" : "text-slate-600"}>
              {cutoff.value}
            </p>
          </div>
        </div>
      </section>

      {/* Shop by Category (18 Official Categories in Exact Order) */}
      <section className="border-t border-slate-100 bg-transparent py-10 sm:py-12">
        <div className="mx-auto max-w-6xl px-4">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between mb-6">
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900">
                Shop by category
              </h2>
              <p className="text-xs sm:text-sm text-slate-500">
                Browse in-stock medicines, injections, surgicals, and rehab supplies by category.
              </p>
            </div>
            <Link
              href="/catalog?all=1"
              className="inline-flex items-center text-xs font-semibold text-teal-700 hover:underline"
            >
              View all products <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </div>

          <CategoryTileGrid tiles={categoryTiles} variant="tinted" />
        </div>
      </section>

      {/* Open B2B Flow Steps */}
      <section className="border-t border-slate-100 bg-transparent py-12">
        <div className="mx-auto max-w-5xl px-4">
          <div className="grid gap-5 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-600 text-white font-bold">
                1
              </div>
              <h2 className="text-sm font-bold text-slate-900">Browse Freely (No Sign-In)</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                Search medicines, companies, packs, MRP, and stock status openly and add items
                straight to your order cart.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <ShieldCheck className="h-5 w-5" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Verify on Cart Page</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                When pressing Place Order, search your shop name and confirm with the last 4 digits
                of your registered mobile (stays active 12 hours).
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-slate-50/60 p-5">
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white">
                <ClipboardCheck className="h-5 w-5" />
              </div>
              <h2 className="text-sm font-bold text-slate-900">Direct Order, No Online Payment</h2>
              <p className="mt-1 text-xs text-slate-600 leading-relaxed">
                {settings.shopName} confirms stock, applies your trade terms, and settles payment
                directly with you.
              </p>
            </div>
          </div>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-6 text-xs font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <PackageCheck className="h-4 w-4 text-teal-600" />
              4,200+ Genuine Pharma &amp; Surgical Items
            </span>
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Direct Distributor Billing Only
            </span>
          </div>
        </div>
      </section>
    </div>
  );
}
