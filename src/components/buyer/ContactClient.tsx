"use client";

import { useState } from "react";
import { Clock, FileBadge2, MapPin, MessageCircle, Phone, Send, Truck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  BUSINESS_PLACEHOLDERS,
  resolveSettingOrPlaceholder,
  type PublicAppSettings,
} from "@/lib/settings/placeholders";

export function ContactClient({
  settings,
  requestedMedicine = "",
}: {
  settings: PublicAppSettings;
  requestedMedicine?: string;
}) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [message, setMessage] = useState(
    requestedMedicine
      ? `Please confirm availability and next restock for: ${requestedMedicine}`
      : ""
  );

  const address = resolveSettingOrPlaceholder(
    settings.shopAddress,
    BUSINESS_PLACEHOLDERS.shopAddress
  );
  const shopPhone = resolveSettingOrPlaceholder(
    settings.shopPhone,
    BUSINESS_PLACEHOLDERS.shopPhone
  );
  const whatsapp = resolveSettingOrPlaceholder(
    settings.shopWhatsapp,
    BUSINESS_PLACEHOLDERS.shopWhatsapp
  );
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

  const waDigits = !whatsapp.isPlaceholder ? whatsapp.value.replace(/\D/g, "") : "";
  const waHref =
    waDigits.length >= 10
      ? `https://wa.me/${waDigits.startsWith("91") ? waDigits : `91${waDigits}`}`
      : null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (waHref) {
      const text = encodeURIComponent(
        `Hello ${settings.shopName}, Enquiry from ${name} (${phone}): ${message}`
      );
      window.open(`${waHref}?text=${text}`, "_blank", "noopener,noreferrer");
      toast.success("Opening WhatsApp with your enquiry details.");
    } else {
      toast.info(
        "Direct WhatsApp/phone details are not yet configured in Admin Settings. Please check back or call the registered trade desk."
      );
    }
    setName("");
    setPhone("");
    setMessage("");
  };

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 space-y-8">
      <div>
        <h1 className="text-3xl font-extrabold text-slate-900">
          Contact {settings.shopName}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Direct B2B pharmaceutical &amp; surgical supply desk for pharmacies, hospitals, and
          clinics.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
        <div className="md:col-span-5 space-y-4">
          <Card>
            <CardContent className="p-5 space-y-4 text-sm text-slate-600">
              <div className="flex items-start gap-3">
                <MapPin className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-slate-900">Office &amp; Godown Address</p>
                  <p className={address.isPlaceholder ? "text-amber-700 text-xs mt-0.5" : ""}>
                    {address.value}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Phone className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold text-slate-900">Order Desk Phone</p>
                  <p className={shopPhone.isPlaceholder ? "text-amber-700 text-xs mt-0.5" : ""}>
                    {shopPhone.value}
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <MessageCircle className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <p className="font-bold text-slate-900">Business WhatsApp</p>
                  <p className={whatsapp.isPlaceholder ? "text-amber-700 text-xs" : ""}>
                    {whatsapp.value}
                  </p>
                  {waHref && (
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-4 w-4" />
                      Chat on WhatsApp
                    </a>
                  )}
                </div>
              </div>

              <div className="flex items-start gap-3 pt-2 border-t border-slate-100">
                <FileBadge2 className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p>
                    <strong className="text-slate-900">Drug Licence (20B/21B):</strong>{" "}
                    <span className={dlno.isPlaceholder ? "text-amber-700" : ""}>{dlno.value}</span>
                  </p>
                  <p>
                    <strong className="text-slate-900">GSTIN:</strong>{" "}
                    <span className={gstin.isPlaceholder ? "text-amber-700" : ""}>
                      {gstin.value}
                    </span>
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3 pt-2 border-t border-slate-100">
                <Clock className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div className="space-y-1 text-xs">
                  <p>
                    <strong className="text-slate-900">Dispatch Cut-off:</strong>{" "}
                    <span className={cutoff.isPlaceholder ? "text-amber-700" : ""}>
                      {cutoff.value}
                    </span>
                  </p>
                  <p className="flex items-start gap-1">
                    <Truck className="h-3.5 w-3.5 text-teal-600 shrink-0 mt-0.5" />
                    <span className={areas.isPlaceholder ? "text-amber-700" : ""}>
                      Areas: {areas.value}
                    </span>
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>

        <Card className="md:col-span-7">
          <CardHeader>
            <CardTitle>Send a Wholesale Enquiry</CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="c-name">Shop / Hospital Name *</Label>
                  <Input
                    id="c-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Shree Medical Stores"
                    className="min-h-[44px]"
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="c-phone">Phone Number *</Label>
                  <Input
                    id="c-phone"
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit mobile"
                    className="min-h-[44px]"
                    required
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="c-msg">Enquiry Details *</Label>
                <Textarea
                  id="c-msg"
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Required stock, hospital indent, party onboarding, or delivery timing..."
                  required
                />
              </div>
              <Button type="submit" className="min-h-[44px] bg-teal-600 hover:bg-teal-700">
                <Send className="h-4 w-4 mr-1.5" />
                {waHref ? "Send via WhatsApp" : "Submit Enquiry"}
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
