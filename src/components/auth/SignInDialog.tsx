"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  ShieldCheck,
  Store,
} from "lucide-react";
import { toast } from "sonner";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  BuyerVerifyFlow,
  type VerifiedBuyerInfo,
} from "@/components/buyer/BuyerVerifyFlow";

interface SignInDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTab?: "buyer" | "admin";
  buyer?: VerifiedBuyerInfo | null;
  buyerSignInEnabled?: boolean;
  adminSignInEnabled?: boolean;
  onBuyerSignedIn: (buyer: VerifiedBuyerInfo) => void;
  onBuyerSignedOut?: () => void;
}

export function SignInDialog({
  open,
  onOpenChange,
  defaultTab = "buyer",
  buyer = null,
  buyerSignInEnabled = true,
  adminSignInEnabled = true,
  onBuyerSignedIn,
  onBuyerSignedOut,
}: SignInDialogProps) {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<"buyer" | "admin">(defaultTab);

  // Admin password tab state
  const [adminPassword, setAdminPassword] = useState("");
  const [showAdminPass, setShowAdminPass] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(defaultTab);
      setAdminError(null);
    }
  }, [open, defaultTab]);

  const handleAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminSignInEnabled) {
      setAdminError("Admin sign-in is disabled until configured on the server.");
      return;
    }
    setAdminLoading(true);
    setAdminError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: adminPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAdminError(
          res.status === 429
            ? sanitizeClientErrorMessage(
                data.error,
                "Too many failed attempts. Please wait and try again."
              )
            : res.status === 503
              ? sanitizeClientErrorMessage(
                  data.error,
                  "Admin sign-in is currently disabled."
                )
              : "Incorrect password"
        );
        return;
      }

      setAdminPassword("");
      onOpenChange(false);
      toast.success("Signed in as Admin");
      router.push("/admin");
      router.refresh();
    } catch {
      setAdminError("Unable to sign in right now. Please try again.");
    } finally {
      setAdminLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="mb-1 flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-header.webp"
              alt="Indrayani Distributors"
              width={56}
              height={32}
              className="h-8 w-auto rounded-md object-contain"
            />
            <DialogTitle>Sign In · साइन इन करें</DialogTitle>
          </div>
          <DialogDescription>
            Sign in as a registered buyer shop / hospital or switch to admin management. · दुकान/अस्पताल
            या एडमिन के रूप में साइन इन करें।
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v === "admin" ? "admin" : "buyer")}
          className="w-full"
        >
          <TabsList className="grid w-full grid-cols-2 h-auto p-1">
            <TabsTrigger
              value="buyer"
              className="min-h-[44px] gap-1.5 text-xs sm:text-sm font-semibold"
            >
              <Store className="h-4 w-4 shrink-0" />
              <span>Buyer · ग्राहक</span>
            </TabsTrigger>
            <TabsTrigger
              value="admin"
              className="min-h-[44px] gap-1.5 text-xs sm:text-sm font-semibold"
            >
              <Lock className="h-4 w-4 shrink-0" />
              <span>Sign in as admin</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="buyer" className="mt-4 space-y-4">
            {buyer && onBuyerSignedOut && (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold uppercase tracking-wide text-emerald-700">
                    Signed in as · लॉग इन खाता
                  </p>
                  <p className="font-extrabold text-slate-900 truncate">{buyer.name}</p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onBuyerSignedOut}
                  className="min-h-[44px] shrink-0 border-emerald-300 bg-white text-red-700 hover:bg-red-50"
                >
                  <LogOut className="h-3.5 w-3.5 mr-1.5" />
                  Sign out
                </Button>
              </div>
            )}

            <BuyerVerifyFlow
              autoFocusSearch
              buyerSignInEnabled={buyerSignInEnabled}
              submitLabel="Sign In · साइन इन करें"
              onVerified={(verified) => {
                onBuyerSignedIn(verified);
                onOpenChange(false);
              }}
            />
          </TabsContent>

          <TabsContent value="admin" className="mt-4 space-y-4">
            {!adminSignInEnabled && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
              >
                <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                <div>
                  <p className="font-bold">Admin sign-in is disabled</p>
                  <p className="mt-0.5">
                    Server admin password is not configured. Please set it in Vercel Environment
                    Variables.
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleAdminSubmit} className="space-y-3.5">
              <div className="space-y-1.5">
                <Label htmlFor="dialog-admin-password" className="text-xs font-bold text-slate-700">
                  Admin Password · एडमिन पासवर्ड
                </Label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-teal-600" />
                  <Input
                    id="dialog-admin-password"
                    type={showAdminPass ? "text" : "password"}
                    autoFocus={activeTab === "admin"}
                    disabled={!adminSignInEnabled || adminLoading}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    placeholder="Enter admin password"
                    autoComplete="current-password"
                    className="min-h-[44px] pl-9 pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPass((v) => !v)}
                    aria-label={showAdminPass ? "Hide admin password" : "Show admin password"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                  >
                    {showAdminPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {adminError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
                >
                  {adminError}
                </div>
              )}

              <Button
                type="submit"
                disabled={!adminSignInEnabled || adminLoading || adminPassword.length === 0}
                className="min-h-[44px] w-full bg-teal-600 hover:bg-teal-700"
              >
                {adminLoading ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <ShieldCheck className="h-4 w-4 mr-1.5" />
                )}
                Sign in as admin · एडमिन लॉग इन करें
              </Button>
            </form>
          </TabsContent>
        </Tabs>
      </DialogContent>
    </Dialog>
  );
}
