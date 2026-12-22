import type { Metadata } from "next";
import {
  BUSINESS_PLACEHOLDERS,
  getPublicAppSettings,
  resolveSettingOrPlaceholder,
} from "@/lib/settings/public";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Terms & Conditions",
  description:
    "B2B wholesale ordering terms, licensing verification, GST invoicing, and direct settlement terms for Indrayani Distributor.",
  alternates: {
    canonical: "/terms",
  },
};

export default async function TermsPage() {
  const settings = await getPublicAppSettings();
  const dlno = resolveSettingOrPlaceholder(settings.shopDlno, BUSINESS_PLACEHOLDERS.shopDlno);
  const gstin = resolveSettingOrPlaceholder(settings.shopGstin, BUSINESS_PLACEHOLDERS.shopGstin);
  const cutoff = resolveSettingOrPlaceholder(
    settings.dispatchCutoff,
    BUSINESS_PLACEHOLDERS.dispatchCutoff
  );
  const areas = resolveSettingOrPlaceholder(
    settings.deliveryAreas,
    BUSINESS_PLACEHOLDERS.deliveryAreas
  );
  const returnPolicy = resolveSettingOrPlaceholder(
    settings.returnPolicyText,
    BUSINESS_PLACEHOLDERS.returnPolicyText
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <h1 className="text-3xl font-extrabold text-slate-900">Terms &amp; Conditions</h1>
      <p className="text-xs text-slate-500">
        Last updated: December 2026 · Wholesale B2B Supply Terms
      </p>

      <div className="space-y-4 text-sm leading-relaxed text-slate-700">
        <p>
          Welcome to the {settings.shopName} B2B Ordering Portal. By submitting an order request,
          you confirm that your establishment holds valid drug licensing and statutory registrations
          under Indian law to purchase pharmaceutical and surgical goods for trade or hospital
          dispensing.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          1. Trade Eligibility &amp; Account Verification
        </h2>
        <p>
          Supplies are made strictly on a B2B wholesale basis to verified medical stores,
          hospitals, and clinics. Portal orders represent formal indent/order requests and are
          subject to account standing verification and stock confirmation by our dispatch desk.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          2. Order Confirmation, Pricing &amp; GST
        </h2>
        <p>
          Estimated subtotals and GST shown on the portal are indicative based on catalogued base
          rates and GST slabs. Final trade rates, applicable schemes, batch expiry dates, and net
          payable amounts are confirmed on the final GST tax invoice issued by{" "}
          {settings.shopName} prior to dispatch.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          3. Direct Settlement (No Online Payment Gateway)
        </h2>
        <p>
          Online payment gateways are not used on this portal. All invoices are settled directly
          with {settings.shopName} per agreed wholesale credit, NEFT/RTGS, cheque, or direct party
          account terms.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          4. Dispatch Cut-off, Delivery Areas &amp; Return Norms
        </h2>
        <ul className="list-disc pl-5 space-y-1.5 text-slate-600">
          <li>
            <strong>Dispatch Cut-off:</strong>{" "}
            <span className={cutoff.isPlaceholder ? "text-amber-700" : ""}>{cutoff.value}</span>
          </li>
          <li>
            <strong>Serviceable Areas:</strong>{" "}
            <span className={areas.isPlaceholder ? "text-amber-700" : ""}>{areas.value}</span>
          </li>
          <li>
            <strong>Return &amp; Expiry Policy:</strong>{" "}
            <span className={returnPolicy.isPlaceholder ? "text-amber-700" : ""}>
              {returnPolicy.value}
            </span>
          </li>
        </ul>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600 space-y-1">
          <p>
            <strong>Distributor Drug Licence (20B/21B):</strong> {dlno.value}
          </p>
          <p>
            <strong>GSTIN:</strong> {gstin.value}
          </p>
        </div>
      </div>
    </div>
  );
}
