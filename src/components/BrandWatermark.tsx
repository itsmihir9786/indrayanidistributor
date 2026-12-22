"use client";

import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Full-viewport fixed brand watermark positioned behind page content.
 * Disabled in print media and rendered subtly (5% buyer / 2.5% admin) so
 * foreground typography keeps WCAG AA+ readability.
 */
export function BrandWatermark() {
  const pathname = usePathname();
  const isAdmin = Boolean(pathname?.startsWith("/admin"));

  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 select-none overflow-hidden"
    >
      <div className="absolute inset-0 bg-gradient-to-br from-sky-50/30 via-transparent to-teal-50/25" />
      <div className="absolute inset-0 flex items-center justify-center p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/brand/logo-watermark.webp"
          alt=""
          width={840}
          height={478}
          decoding="async"
          className={cn(
            "h-auto object-contain w-[90vw] sm:w-[60vw] max-w-[780px]",
            isAdmin ? "opacity-[0.025]" : "opacity-[0.05]"
          )}
        />
      </div>
    </div>
  );
}
