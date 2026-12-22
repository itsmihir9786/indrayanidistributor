import type { Metadata } from "next";
import Link from "next/link";
import {
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  FileBadge2,
  MapPin,
  ShieldCheck,
  Truck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  BUSINESS_PLACEHOLDERS,
  getPublicAppSettings,
  resolveSettingOrPlaceholder,
} from "@/lib/settings/public";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "About Us",
  description:
    "Licensed B2B pharmaceutical and surgical wholesale distributor supplying medical shops, hospitals, and clinics.",
  alternates: {
    canonical: "/about",
  },
};

export default async function AboutPage() {
  const settings = await getPublicAppSettings();
  const dlno = resolveSettingOrPlaceholder(settings.shopDlno, BUSINESS_PLACEHOLDERS.shopDlno);
  const gstin = resolveSettingOrPlaceholder(settings.shopGstin, BUSINESS_PLACEHOLDERS.shopGstin);
  const address = resolveSettingOrPlaceholder(
    settings.shopAddress,
    BUSINESS_PLACEHOLDERS.shopAddress
  );
  const phone = resolveSettingOrPlaceholder(settings.shopPhone, BUSINESS_PLACEHOLDERS.shopPhone);
  const whatsapp = resolveSettingOrPlaceholder(
    settings.shopWhatsapp,
    BUSINESS_PLACEHOLDERS.shopWhatsapp
  );
  const cutoff = resolveSettingOrPlaceholder(
    settings.dispatchCutoff,
    BUSINESS_PLACEHOLDERS.dispatchCutoff
  );
  const areas = resolveSettingOrPlaceholder(
    settings.deliveryAreas,
    BUSINESS_PLACEHOLDERS.deliveryAreas
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 space-y-10">
      <section className="rounded-3xl bg-gradient-to-br from-teal-700 to-emerald-600 p-8 sm:p-10 text-white">
        <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-xs font-bold">
          ABOUT {settings.shopName.toUpperCase()}
        </span>
        <h1 className="mt-3 text-3xl sm:text-4xl font-extrabold">
          Licensed B2B Pharmaceutical &amp; Surgical Wholesale Supply
        </h1>
        <p className="mt-3 max-w-2xl text-sm sm:text-base text-teal-50">
          {settings.shopName} supplies licensed retail medical shops, hospitals, and clinics with
          verified pharmaceutical formulations, critical-care injections, and surgical consumables.
          Orders placed on this portal are confirmed directly by our billing desk and settled via
          direct B2B account billing — with no online payment gateway.
        </p>
      </section>

      <section className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {[
          {
            icon: ShieldCheck,
            title: "Authorized Wholesale Stock",
            desc: "Procured directly from authorized pharmaceutical companies and C&F hubs with full batch traceability.",
          },
          {
            icon: ClipboardCheck,
            title: "Direct Confirmation & Billing",
            desc: "Every order request is reviewed by our dispatch desk for stock allocation and GST tax invoicing.",
          },
          {
            icon: Truck,
            title: "Trade Route Logistics",
            desc: "Scheduled wholesale deliveries tailored for retail chemists, nursing homes, and hospital stores.",
          },
          {
            icon: Building2,
            title: "No Online Payment Gateway",
            desc: "Settle invoices directly with the distributor through your approved credit, NEFT/RTGS, or direct terms.",
          },
        ].map((item) => (
          <div
            key={item.title}
            className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2.5"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <item.icon className="h-5 w-5" />
            </div>
            <h2 className="font-bold text-slate-900">{item.title}</h2>
            <p className="text-xs leading-relaxed text-slate-600">{item.desc}</p>
          </div>
        ))}
      </section>

      {/* Statutory & Dispatch Credentials */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 space-y-4">
        <h2 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
          <FileBadge2 className="h-5 w-5 text-teal-600" />
          Wholesale Registration &amp; Dispatch Details
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 text-xs sm:text-sm">
          <div className="rounded-xl bg-slate-50 p-3.5 space-y-1">
            <p className="font-bold text-slate-800">Drug Licence No. (20B / 21B)</p>
            <p className={dlno.isPlaceholder ? "text-amber-700 font-medium" : "text-slate-700"}>
              {dlno.value}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 space-y-1">
            <p className="font-bold text-slate-800">GSTIN</p>
            <p className={gstin.isPlaceholder ? "text-amber-700 font-medium" : "text-slate-700"}>
              {gstin.value}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 space-y-1">
            <p className="font-bold text-slate-800 flex items-center gap-1.5">
              <MapPin className="h-4 w-4 text-teal-600" /> Registered Address &amp; Coverage
            </p>
            <p className={address.isPlaceholder ? "text-amber-700 font-medium" : "text-slate-700"}>
              {address.value}
            </p>
            <p className={areas.isPlaceholder ? "text-amber-700 text-xs" : "text-slate-600 text-xs"}>
              Delivery areas: {areas.value}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 p-3.5 space-y-1">
            <p className="font-bold text-slate-800 flex items-center gap-1.5">
              <Clock className="h-4 w-4 text-teal-600" /> Support &amp; Dispatch Cut-off
            </p>
            <p className={phone.isPlaceholder ? "text-amber-700 font-medium" : "text-slate-700"}>
              Phone: {phone.value}
            </p>
            <p className={whatsapp.isPlaceholder ? "text-amber-700 font-medium" : "text-slate-700"}>
              WhatsApp: {whatsapp.value}
            </p>
            <p className={cutoff.isPlaceholder ? "text-amber-700 text-xs" : "text-slate-600 text-xs"}>
              Cut-off: {cutoff.value}
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-slate-50 p-6 sm:p-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold text-slate-900 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-teal-600" />
            Ready to send your purchase order?
          </h2>
          <p className="text-sm text-slate-600">
            Browse our active wholesale catalogue or contact our trade desk to onboard your
            medical shop or hospital.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Button asChild variant="outline" className="min-h-[44px]">
            <Link href="/contact">Contact Trade Desk</Link>
          </Button>
          <Button asChild className="min-h-[44px] bg-teal-600 hover:bg-teal-700">
            <Link href="/catalog">Browse Catalogue</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
