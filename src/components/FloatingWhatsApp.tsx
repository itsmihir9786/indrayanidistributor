"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle } from "lucide-react";

export function FloatingWhatsApp({ whatsappDigits }: { whatsappDigits?: string }) {
  const pathname = usePathname();
  const [waDigits, setWaDigits] = useState<string>(whatsappDigits || "");

  useEffect(() => {
    if (whatsappDigits) return;
    fetch("/api/buyers/session")
      .then((r) => r.json())
      .then((data) => {
        const raw = data?.settings?.shopWhatsapp;
        if (typeof raw === "string" && raw.trim()) {
          const digits = raw.replace(/\D/g, "");
          setWaDigits(digits.length === 10 ? `91${digits}` : digits);
        }
      })
      .catch(() => {});
  }, [whatsappDigits]);

  if (pathname?.startsWith("/admin") || !waDigits) return null;

  return (
    <a
      href={`https://wa.me/${waDigits}?text=Hello%20Indrayani%20Distributor%2C%20I%20would%20like%20to%20enquire%20about%20a%20medicine.`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Chat on WhatsApp"
      className="no-print fixed bottom-5 right-5 z-40 flex items-center gap-2 rounded-full bg-emerald-600 px-4 py-3 text-sm font-bold text-white shadow-lg transition hover:scale-105 hover:bg-emerald-700"
    >
      <MessageCircle className="h-5 w-5 fill-white/20" />
      <span className="hidden sm:inline">WhatsApp Order</span>
    </a>
  );
}
