"use client";

import { useState } from "react";
import { CheckCircle2, Loader2, Store } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

interface RegisterRequestModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialName?: string;
}

export function RegisterRequestModal({
  open,
  onOpenChange,
  initialName = "",
}: RegisterRequestModalProps) {
  const [name, setName] = useState(initialName);
  const [type, setType] = useState<"medical" | "hospital" | "clinic" | "other">("medical");
  const [contactPerson, setContactPerson] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState("");
  const [area, setArea] = useState("");
  const [address, setAddress] = useState("");
  const [gstin, setGstin] = useState("");
  const [dlNo, setDlNo] = useState("");
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const resetForm = () => {
    setName(initialName);
    setType("medical");
    setContactPerson("");
    setPhone("");
    setWhatsapp("");
    setEmail("");
    setCity("");
    setArea("");
    setAddress("");
    setGstin("");
    setDlNo("");
    setNotes("");
    setSubmitted(false);
  };

  const handleOpenChange = (next: boolean) => {
    if (next) {
      if (initialName && !name) setName(initialName);
    } else {
      setSubmitted(false);
    }
    onOpenChange(next);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await fetch("/api/buyers/register-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          type,
          contact_person: contactPerson,
          phone,
          whatsapp,
          email,
          city,
          area,
          address,
          gstin,
          drug_licence_no: dlNo,
          notes,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to submit registration request");
        return;
      }
      setSubmitted(true);
      toast.success("Registration request sent to Indrayani Distributor!");
    } catch {
      toast.error("Network error submitting request. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Store className="h-5 w-5 text-teal-600" />
            Request Buyer Registration
          </DialogTitle>
          <DialogDescription>
            Not listed in search? Fill your medical shop, hospital, or clinic details. Admin will
            approve your account soon.
          </DialogDescription>
        </DialogHeader>

        {submitted ? (
          <div className="space-y-4 py-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-bold text-slate-900">Request Received!</h3>
              <p className="text-sm text-slate-600">
                Thank you. Indrayani Distributor will verify your details and add your account to
                the portal shortly.
              </p>
            </div>
            <Button
              type="button"
              onClick={() => {
                resetForm();
                onOpenChange(false);
              }}
              className="w-full"
            >
              Done
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="reg-name">
                  Shop / Hospital / Clinic Name <span className="text-red-600">*</span>
                </Label>
                <Input
                  id="reg-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Shree Medical & General Stores"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-type">Buyer Type</Label>
                <select
                  id="reg-type"
                  value={type}
                  onChange={(e) =>
                    setType(e.target.value as "medical" | "hospital" | "clinic" | "other")
                  }
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="medical">Medical Shop / Chemist</option>
                  <option value="hospital">Hospital / Nursing Home</option>
                  <option value="clinic">Doctor Clinic / Lab</option>
                  <option value="other">Other</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-contact">Contact Person</Label>
                <Input
                  id="reg-contact"
                  value={contactPerson}
                  onChange={(e) => setContactPerson(e.target.value)}
                  placeholder="Owner / Doctor / Manager"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-phone">
                  Mobile Number <span className="text-red-600">*</span>
                </Label>
                <Input
                  id="reg-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="10-digit mobile (e.g. 9822012345)"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-wa">WhatsApp Number (if different)</Label>
                <Input
                  id="reg-wa"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="Optional"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-city">
                  City <span className="text-red-600">*</span>
                </Label>
                <Input
                  id="reg-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="e.g. Kalyan, Dombivli, Thane"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-area">Area / Locality</Label>
                <Input
                  id="reg-area"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="e.g. Khadakpada, East"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="reg-address">Full Address</Label>
                <Input
                  id="reg-address"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Shop/Building name, landmark"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-gst">GSTIN (optional)</Label>
                <Input
                  id="reg-gst"
                  value={gstin}
                  onChange={(e) => setGstin(e.target.value.toUpperCase())}
                  placeholder="27XXXXX0000X1Z5"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="reg-dl">Drug Licence No (optional)</Label>
                <Input
                  id="reg-dl"
                  value={dlNo}
                  onChange={(e) => setDlNo(e.target.value)}
                  placeholder="20B / 21B licence no"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="reg-email">Email (optional)</Label>
                <Input
                  id="reg-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="shop@example.com"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <Label htmlFor="reg-notes">Notes (optional)</Label>
                <Textarea
                  id="reg-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Any message for Indrayani Distributor"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
                Submit Request
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
