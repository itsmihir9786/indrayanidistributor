import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "sonner";
import { BrandWatermark } from "@/components/BrandWatermark";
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
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/brand/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/favicon-16.png", sizes: "16x16", type: "image/png" },
      { url: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/brand/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "Indrayani Distributor",
    title: "Indrayani Distributor | B2B Pharma & Surgical Ordering Portal",
    description:
      "Authorized B2B pharmaceutical & surgical wholesale ordering portal for medical shops, hospitals, and clinics.",
    url: siteUrl,
    images: [
      {
        url: "/brand/og-image.png",
        width: 1200,
        height: 630,
        alt: "Indrayani Distributor — B2B Pharma & Surgical Ordering Portal",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Indrayani Distributor | B2B Pharma & Surgical Ordering Portal",
    description:
      "Authorized B2B pharmaceutical & surgical wholesale ordering portal for medical shops, hospitals, and clinics.",
    images: ["/brand/og-image.png"],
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
        <div className="relative flex min-h-screen flex-col bg-white">
          <BrandWatermark />
          <Header />
          <main className="relative z-10 flex-1">{children}</main>
          <Footer />
        </div>
        <CartDrawer />
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}
