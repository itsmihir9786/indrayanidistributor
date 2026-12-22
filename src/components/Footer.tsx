"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BUSINESS_PLACEHOLDERS,
  resolveSettingOrPlaceholder,
  type PublicAppSettings,
} from "@/lib/settings/placeholders";

export function Footer() {
  const pathname = usePathname();
  const [settings, setSettings] = useState<PublicAppSettings | null>(null);

  useEffect(() => {
    if (pathname?.startsWith("/admin")) return;
    fetch("/api/buyers/session")
      .then((r) => r.json())
      .then((data) => {
        if (data.settings) setSettings(data.settings);
      })
      .catch(() => { });
  }, [pathname]);

  if (pathname?.startsWith("/admin")) return null;

  const shopName = settings?.shopName || "Indrayani Distributor";
  const dlno = resolveSettingOrPlaceholder(settings?.shopDlno, BUSINESS_PLACEHOLDERS.shopDlno);
  const gstin = resolveSettingOrPlaceholder(settings?.shopGstin, BUSINESS_PLACEHOLDERS.shopGstin);
  const address = resolveSettingOrPlaceholder(settings?.shopAddress, BUSINESS_PLACEHOLDERS.shopAddress);
  const phone = resolveSettingOrPlaceholder(settings?.shopPhone, BUSINESS_PLACEHOLDERS.shopPhone);

  return (
    <footer className="no-print relative z-10 border-t border-slate-200 bg-slate-900 text-slate-300 pb-20 sm:pb-0">
      <div className="mx-auto max-w-7xl px-4 py-8 space-y-6">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2 max-w-md">
            <div className="flex items-center gap-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-header.webp"
                alt="Indrayani Distributors Logo"
                width={56}
                height={32}
                className="h-8 w-auto rounded-md object-contain shadow-xs"
              />
              <span className="text-sm font-extrabold text-white">{shopName}</span>
            </div>
            <p className="text-xs text-slate-400">
              Authorized B2B Pharmaceutical &amp; Surgical Wholesale Distributor · Direct credit /
              invoice settlement with distributor (no online payment gateway).
            </p>
            <div className="space-y-1 text-[11px] text-slate-400 pt-1">
              <p>
                <strong className="text-slate-300">Drug Licence (20B/21B):</strong>{" "}
                <span className={dlno.isPlaceholder ? "text-amber-300" : ""}>{dlno.value}</span>
              </p>
              <p>
                <strong className="text-slate-300">GSTIN:</strong>{" "}
                <span className={gstin.isPlaceholder ? "text-amber-300" : ""}>{gstin.value}</span>
              </p>
              <p>
                <strong className="text-slate-300">Address:</strong>{" "}
                <span className={address.isPlaceholder ? "text-amber-300" : ""}>
                  {address.value}
                </span>
              </p>
              <p>
                <strong className="text-slate-300">Phone:</strong>{" "}
                <span className={phone.isPlaceholder ? "text-amber-300" : ""}>{phone.value}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <Link
              href="/"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              Home
            </Link>
            <Link
              href="/catalog"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              Catalogue
            </Link>
            <Link
              href="/my-orders"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              My Orders
            </Link>
            <Link
              href="/about"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              About Us
            </Link>
            <Link
              href="/contact"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              Contact
            </Link>
            <Link
              href="/privacy-policy"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              Privacy Policy
            </Link>
            <Link
              href="/refund-policy"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              Return Policy
            </Link>
            <Link
              href="/terms"
              className="inline-flex min-h-[44px] items-center px-2 hover:text-teal-400"
            >
              Terms
            </Link>
          </div>
        </div>

        <div className="border-t border-slate-800 pt-4 text-[11px] text-slate-500 flex flex-col sm:flex-row justify-between gap-2">
          <span>
            © {new Date().getFullYear()} {shopName}. All rights reserved.
          </span>
          <span>B2B Ordering Portal · Medical Shops, Hospitals &amp; Clinics</span>
        </div>
      </div>
    </footer>
  );
}
