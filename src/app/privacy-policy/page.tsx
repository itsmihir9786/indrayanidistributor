import type { Metadata } from "next";
import {
  BUSINESS_PLACEHOLDERS,
  getPublicAppSettings,
  resolveSettingOrPlaceholder,
} from "@/lib/settings/public";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description:
    "How Indrayani Distributor collects, stores, and protects B2B buyer business details and wholesale order records.",
  alternates: {
    canonical: "/privacy-policy",
  },
};

export default async function PrivacyPolicyPage() {
  const settings = await getPublicAppSettings();
  const phone = resolveSettingOrPlaceholder(settings.shopPhone, BUSINESS_PLACEHOLDERS.shopPhone);
  const whatsapp = resolveSettingOrPlaceholder(
    settings.shopWhatsapp,
    BUSINESS_PLACEHOLDERS.shopWhatsapp
  );
  const address = resolveSettingOrPlaceholder(
    settings.shopAddress,
    BUSINESS_PLACEHOLDERS.shopAddress
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 space-y-6">
      <h1 className="text-3xl font-extrabold text-slate-900">Privacy Policy</h1>
      <p className="text-xs text-slate-500">
        Last updated: December 2026 · Applicable to B2B Wholesale Buyers
      </p>

      <div className="space-y-4 text-sm leading-relaxed text-slate-700">
        <p>
          {settings.shopName} operates this portal exclusively for licensed retail pharmacies,
          hospitals, clinics, and institutional healthcare buyers. This policy explains how your
          business account data and order requests are handled.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          1. Business &amp; Account Information We Store
        </h2>
        <p>
          We maintain trade directory records—including your shop/hospital name, contact person,
          registered phone/WhatsApp numbers, GSTIN, Drug Licence number (20B/21B), and delivery
          address—on secure hosted PostgreSQL databases solely to verify buyer accounts, comply with
          pharmaceutical wholesale regulations, and process B2B purchase order requests.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          2. Order Requests, Draft Cart &amp; Cookies
        </h2>
        <p>
          After verifying your registered account, an encrypted <code>httpOnly</code> session cookie
          keeps your buyer session active for portal ordering and order tracking. Unsubmitted draft
          cart items may be saved in your browser so you do not lose work while building an order;
          submitted orders are stored securely on our server and dispatched to the distributor for
          direct confirmation and billing.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          3. Notifications &amp; Direct Settlement
        </h2>
        <p>
          Because all payment settlements occur directly between you and {settings.shopName}, this
          portal never collects or stores online banking or payment gateway credentials. Order
          confirmations and dispatch updates may be communicated via your registered email, phone, or
          WhatsApp number.
        </p>

        <h2 className="text-lg font-bold text-slate-900 pt-2">
          4. Data Updates &amp; Privacy Requests
        </h2>
        <p>
          To update your registered phone number, GSTIN, Drug Licence details, or party master
          information, reach out to our trade desk:
        </p>
        <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm text-slate-600">
          <li>
            <strong>Address:</strong> {address.value}
          </li>
          <li>
            <strong>Phone:</strong> {phone.value}
          </li>
          <li>
            <strong>WhatsApp:</strong> {whatsapp.value}
          </li>
        </ul>
      </div>
    </div>
  );
}
