import type { Metadata } from "next";
import {
  BUSINESS_PLACEHOLDERS,
  getPublicAppSettings,
  resolveSettingOrPlaceholder,
} from "@/lib/settings/public";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Batch, Expiry & Return Policy",
  description:
    "Wholesale return, breakage, and expiry adjustment guidelines for Indrayani Distributor B2B buyers.",
  alternates: {
    canonical: "/refund-policy",
  },
};

export default async function RefundPolicyPage() {
  const settings = await getPublicAppSettings();
  const returnPolicy = resolveSettingOrPlaceholder(
    settings.returnPolicyText,
    BUSINESS_PLACEHOLDERS.returnPolicyText
  );
  const phone = resolveSettingOrPlaceholder(settings.shopPhone, BUSINESS_PLACEHOLDERS.shopPhone);
  const whatsapp = resolveSettingOrPlaceholder(
    settings.shopWhatsapp,
    BUSINESS_PLACEHOLDERS.shopWhatsapp
  );
  const gstin = resolveSettingOrPlaceholder(settings.shopGstin, BUSINESS_PLACEHOLDERS.shopGstin);
  const dlno = resolveSettingOrPlaceholder(settings.shopDlno, BUSINESS_PLACEHOLDERS.shopDlno);

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <h1 className="text-3xl font-extrabold text-slate-900">
        Batch, Expiry &amp; Return Policy
      </h1>
      <p className="text-xs text-slate-500">
        Last updated: December 2026 · Wholesale Credit Note &amp; Return Norms
      </p>

      <div className="space-y-4 text-sm leading-relaxed text-slate-700">
        <p>
          All supplies from {settings.shopName} are governed by wholesale pharmaceutical trade norms
          and direct party ledger settlement. Online payment gateways are not used on this portal.
        </p>

        <div className="rounded-2xl border border-slate-200 bg-slate-50 p-5 space-y-2">
          <h2 className="text-base font-bold text-slate-900">
            1. Batch, Breakage &amp; Expiry Return Norms
          </h2>
          <p
            className={`whitespace-pre-line text-sm ${
              returnPolicy.isPlaceholder ? "text-amber-700 font-medium" : "text-slate-700"
            }`}
          >
            {returnPolicy.value}
          </p>
        </div>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          2. Inspection at Delivery &amp; Non-Returnable Goods
        </h2>
        <p>
          Receiving medical stores and hospital pharmacies must verify physical carton count,
          cold-chain temperature tags (insulin, vaccines, biologics), intact manufacturer seals,
          and batch numbers against the physical GST invoice at the time of delivery. Opened
          packs, damaged barcodes, and unrefrigerated cold-chain returns are not eligible once
          accepted at delivery.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          3. Direct Credit Note Settlement
        </h2>
        <p>
          Approved batch/expiry claims or short-supply adjustments are settled directly through GST
          credit notes adjusted against your party ledger by our accounts desk — not via automated
          online gateway refunds.
        </p>

        <div className="rounded-xl border border-slate-200 p-4 text-xs text-slate-600 space-y-1">
          <p>
            <strong>Distributor Drug Licence (20B/21B):</strong> {dlno.value}
          </p>
          <p>
            <strong>GSTIN:</strong> {gstin.value}
          </p>
          <p>
            <strong>Returns &amp; Billing Desk:</strong> Phone: {phone.value} · WhatsApp:{" "}
            {whatsapp.value}
          </p>
        </div>
      </div>
    </div>
  );
}
