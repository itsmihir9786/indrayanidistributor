import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "sonner";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { CartDrawer } from "@/components/CartDrawer";
import { getSiteUrl } from "@/lib/public-env";

const siteUrl = getSiteUrl();

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Indrayani Distributor | B2B Pharma & Surgical Ordering Portal",
    template: "%s | Indrayani Distributor",
  },
  description:
    "B2B ordering portal for Indrayani Distributor. Medical shops, hospitals, and clinics can search their account, browse 4,200+ medicines and surgicals, and place direct wholesale order requests.",
  alternates: {
    canonical: "./",
  },
  openGraph: {
    type: "website",
    siteName: "Indrayani Distributor",
    title: "Indrayani Distributor | B2B Pharma & Surgical Ordering Portal",
    description:
      "Authorized B2B pharmaceutical & surgical wholesale ordering portal for medical shops, hospitals, and clinics.",
    url: siteUrl,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="font-sans antialiased">
        <div className="flex min-h-screen flex-col bg-white">
          <Header />
          <main className="flex-1">{children}</main>
          <Footer />
        </div>
        <CartDrawer />
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
