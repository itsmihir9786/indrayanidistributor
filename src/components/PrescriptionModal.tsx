"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileText, ImagePlus, Sparkles, Upload } from "lucide-react";
import { toast } from "sonner";
import { DeliveryMode, Product } from "@/types";
import { useStore } from "@/lib/store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

// Built-in SVG data URL sample prescription for fast 1-click sales demos
const SAMPLE_RX_DATA_URL =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`
  <svg xmlns="http://www.w3.org/2000/svg" width="480" height="320" viewBox="0 0 480 320">
    <rect width="480" height="320" fill="#f8fafc" stroke="#cbd5e1" stroke-width="2"/>
    <rect x="0" y="0" width="480" height="58" fill="#0d9488"/>
    <text x="24" y="36" fill="#ffffff" font-family="Arial, sans-serif" font-size="18" font-weight="bold">Dr. S. Deshpande Clinic, Pune (Reg: MMC-44812)</text>
    <text x="24" y="88" fill="#0f172a" font-family="Arial, sans-serif" font-size="14" font-weight="bold">Rx</text>
    <text x="24" y="118" fill="#334155" font-family="Arial, sans-serif" font-size="14">1. Tab. Augmentin 625 Duo — 1-0-1 x 5 days</text>
    <text x="24" y="148" fill="#334155" font-family="Arial, sans-serif" font-size="14">2. Cap. Pan-D PR — 1-0-0 (Before Breakfast) x 10 days</text>
    <text x="24" y="178" fill="#334155" font-family="Arial, sans-serif" font-size="14">3. Tab. Telma 40 — 1-0-0 Daily</text>
    <line x1="24" y1="220" x2="456" y2="220" stroke="#e2e8f0" stroke-dasharray="4 4"/>
    <text x="24" y="254" fill="#64748b" font-family="Arial, sans-serif" font-size="12">Sample Digital Prescription for Indrayani Distributor Demo</text>
    <text x="320" y="290" fill="#0d9488" font-family="Arial, sans-serif" font-size="14" font-style="italic">Signed: Dr. S. Deshpande</text>
  </svg>
`);

export function PrescriptionModal({
  open,
  onOpenChange,
  initialProduct,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialProduct?: Product | null;
}) {
  const router = useRouter();
  const customerSession = useStore((s) => s.customerSession);
  const createPrescriptionOrder = useStore((s) => s.createPrescriptionOrder);

  const [patientName, setPatientName] = useState(customerSession?.name || "");
  const [phone, setPhone] = useState(customerSession?.phone || "");
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>("delivery");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState(
    initialProduct
      ? `Requested medicine: ${initialProduct.name} (${initialProduct.packSize})`
      : ""
  );
  const [previewUrl, setPreviewUrl] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      toast.error("Image is larger than 3 MB. Please pick a smaller image.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPreviewUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!patientName.trim()) {
      toast.error("Please enter the patient name.");
      return;
    }
    if (phone.replace(/\D/g, "").length < 10) {
      toast.error("Please enter a valid 10-digit phone number.");
      return;
    }
    if (!previewUrl) {
      toast.error("Please upload a prescription image or click 'Use Sample Rx'.");
      return;
    }
    if (deliveryMode === "delivery" && !address.trim()) {
      toast.error("Please enter delivery address.");
      return;
    }

    setSubmitting(true);
    const order = createPrescriptionOrder({
      patientName,
      phone,
      address,
      deliveryMode,
      prescriptionImage: previewUrl,
      notes:
        notes.trim() ||
        (initialProduct
          ? `Requested: ${initialProduct.name}`
          : undefined),
      requestedProductId: initialProduct?.id,
    });

    toast.success(`Prescription request ${order.id} submitted!`);
    setSubmitting(false);
    onOpenChange(false);
    setPreviewUrl("");
    setNotes("");
    router.push(`/order-success/${order.id}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-teal-800">
            <FileText className="h-5 w-5 text-teal-600" />
            Upload Doctor Prescription
          </DialogTitle>
          <DialogDescription>
            {initialProduct
              ? `"${initialProduct.name}" requires a valid prescription. Upload your Rx and our pharmacist will confirm your order.`
              : "Upload a photo of your prescription. Our licensed pharmacist will verify & dispatch your medicines."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Image upload */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Prescription Image *</Label>
              <button
                type="button"
                onClick={() => setPreviewUrl(SAMPLE_RX_DATA_URL)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
              >
                <Sparkles className="h-3.5 w-3.5" />
                Use Sample Rx (Demo)
              </button>
            </div>

            {previewUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-teal-200 bg-slate-50 p-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previewUrl}
                  alt="Prescription preview"
                  className="mx-auto max-h-48 rounded-lg object-contain"
                />
                <div className="mt-2 flex items-center justify-between px-1">
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Prescription ready
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewUrl("")}
                    className="text-xs font-medium text-red-600 hover:underline"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/40 px-4 py-6 text-center transition hover:bg-teal-50">
                <ImagePlus className="h-8 w-8 text-teal-600" />
                <span className="mt-2 text-sm font-semibold text-slate-800">
                  Click to upload Rx photo (JPG, PNG)
                </span>
                <span className="mt-0.5 text-xs text-slate-500">
                  Or click &quot;Use Sample Rx&quot; above for quick testing
                </span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rx-patient">Patient Name *</Label>
              <Input
                id="rx-patient"
                placeholder="e.g. Suresh Kulkarni"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rx-phone">Mobile Number *</Label>
              <Input
                id="rx-phone"
                type="tel"
                placeholder="10-digit mobile"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setDeliveryMode("delivery")}
              className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                deliveryMode === "delivery"
                  ? "border-teal-600 bg-teal-50 text-teal-800"
                  : "border-slate-200 text-slate-600"
              }`}
            >
              Home Delivery
            </button>
            <button
              type="button"
              onClick={() => setDeliveryMode("pickup")}
              className={`flex-1 rounded-lg border px-3 py-2 text-xs font-semibold transition ${
                deliveryMode === "pickup"
                  ? "border-teal-600 bg-teal-50 text-teal-800"
                  : "border-slate-200 text-slate-600"
              }`}
            >
              Store Pickup
            </button>
          </div>

          {deliveryMode === "delivery" && (
            <div className="space-y-1.5">
              <Label htmlFor="rx-address">Delivery Address *</Label>
              <Input
                id="rx-address"
                placeholder="House/Flat no., Street, Landmark, Pin"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                required
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="rx-notes">Notes for Pharmacist (optional)</Label>
            <Textarea
              id="rx-notes"
              placeholder="e.g. Need full course for 5 days, call before dispatch"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>

          <Button
            type="submit"
            variant="accent"
            size="lg"
            className="w-full"
            disabled={submitting}
          >
            <Upload className="h-4 w-4" />
            {submitting ? "Submitting..." : "Submit Prescription Request"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
