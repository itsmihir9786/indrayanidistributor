import type { Metadata } from "next";
import { getPublicAppSettings } from "@/lib/settings/public";
import { ContactClient } from "@/components/buyer/ContactClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Contact Trade Desk",
  description:
    "Contact Indrayani Distributor for wholesale pharma supply, hospital indents, licensing details, and delivery coverage.",
  alternates: {
    canonical: "/contact",
  },
};

export default async function ContactPage() {
  const settings = await getPublicAppSettings();
  return <ContactClient settings={settings} />;
}
