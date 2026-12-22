"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Hospital,
  KeyRound,
  Loader2,
  MapPin,
  PhoneCall,
  Search,
  ShieldCheck,
  Stethoscope,
  Store,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import { useB2BCart } from "@/lib/cart/store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { BuyerType, PublicBuyerSuggestion } from "@/lib/supabase/types";
import { RegisterRequestModal } from "./RegisterRequestModal";

export interface VerifiedBuyerInfo {
  buyerId: string;
  name: string;
  type: BuyerType;
  area: string | null;
  city: string | null;
}

const TYPE_META: Record<
  BuyerType,
  { label: string; icon: typeof Store; badgeClass: string }
> = {
  medical: {
    label: "Medical Shop",
    icon: Store,
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
  },
  hospital: {
    label: "Hospital",
    icon: Hospital,
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  clinic: {
    label: "Clinic",
    icon: Stethoscope,
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  other: {
    label: "Institution",
    icon: Building2,
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
};

function HighlightMatch({ text, query }: { text: string; query: string }) {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  if (tokens.length === 0) return <>{text}</>;

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const regex = new RegExp(`(${escaped.join("|")})`, "gi");
  const parts = text.split(regex);

  return (
    <>
      {parts.map((part, idx) =>
        tokens.some((t) => part.toLowerCase() === t) ||
        tokens.some((t) => part.toLowerCase().includes(t) && part.length <= t.length + 2) ? (
          <mark
            key={idx}
            className="rounded bg-teal-100 px-0.5 font-bold text-teal-900"
          >
            {part}
          </mark>
        ) : (
          <span key={idx}>{part}</span>
        )
      )}
    </>
  );
}

export function broadcastBuyerSessionChange(buyer: VerifiedBuyerInfo | null) {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent("indrayani:buyer-updated", { detail: buyer }));
  }
}

interface BuyerVerifyFlowProps {
  onVerified: (buyer: VerifiedBuyerInfo) => void;
  buyerSignInEnabled?: boolean;
  submitLabel?: string;
  autoFocusSearch?: boolean;
}

export function BuyerVerifyFlow({
  onVerified,
  buyerSignInEnabled: buyerSignInEnabledProp,
  submitLabel = "Sign In · साइन इन करें",
  autoFocusSearch = false,
}: BuyerVerifyFlowProps) {
  const cartItems = useB2BCart((s) => s.items);

  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PublicBuyerSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [buyerSignInEnabled, setBuyerSignInEnabled] = useState<boolean>(
    buyerSignInEnabledProp ?? true
  );
  const [selectedBuyer, setSelectedBuyer] = useState<PublicBuyerSuggestion | null>(null);

  // Step 2: Shared buyer access password
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  // Optional callback support if a shop needs help signing in
  const [callbackMode, setCallbackMode] = useState(false);
  const [callbackPhone, setCallbackPhone] = useState("");
  const [callbackNotes, setCallbackNotes] = useState("");
  const [sendingCallback, setSendingCallback] = useState(false);
  const [callbackRef, setCallbackRef] = useState<string | null>(null);
  const [callbackError, setCallbackError] = useState<string | null>(null);

  const [registerOpen, setRegisterOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (typeof buyerSignInEnabledProp === "boolean") {
      setBuyerSignInEnabled(buyerSignInEnabledProp);
      return;
    }
    fetch("/api/buyers/session")
      .then((r) => r.json())
      .then((data) => {
        if (typeof data.buyerSignInEnabled === "boolean") {
          setBuyerSignInEnabled(data.buyerSignInEnabled);
        }
      })
      .catch(() => {});
  }, [buyerSignInEnabledProp]);

  // Debounced search (min 2 chars)
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setSuggestions([]);
      setHasSearched(false);
      setSearchError(null);
      setActiveIndex(-1);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      setSearchError(null);
      try {
        const res = await fetch(`/api/buyers/search?q=${encodeURIComponent(trimmed)}`);
        const data = await res.json();
        if (res.ok) {
          setSuggestions(data.suggestions || []);
          setOpenDropdown(true);
          setHasSearched(true);
          setActiveIndex(-1);
        } else if (res.status === 429) {
          toast.error(data.error || "Too many searches. Please wait a second.");
        } else {
          setSuggestions([]);
          setSearchError(
            sanitizeClientErrorMessage(data.error, "Unable to search buyer accounts right now.")
          );
          setOpenDropdown(true);
          setHasSearched(true);
        }
      } catch {
        setSearchError("Network error while searching.");
        setOpenDropdown(true);
      } finally {
        setLoading(false);
      }
    }, 180);

    return () => clearTimeout(timer);
  }, [query]);

  const submitVerification = useCallback(
    async (buyer: PublicBuyerSuggestion, accessPassword: string) => {
      if (!buyerSignInEnabled) {
        setVerifyError("Buyer sign-in is disabled. Please contact Indrayani Distributor.");
        return;
      }
      setVerifying(true);
      setVerifyError(null);
      try {
        const res = await fetch("/api/buyers/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            buyerId: buyer.id,
            password: accessPassword,
          }),
        });
        const data = await res.json();

        if (!res.ok) {
          if (data.buyerSignInDisabled) {
            setBuyerSignInEnabled(false);
          }
          setVerifyError(
            sanitizeClientErrorMessage(
              data.error,
              "Incorrect shop access password. Please try again."
            )
          );
          return;
        }

        const verifiedBuyer = data.buyer as VerifiedBuyerInfo;
        setPassword("");
        broadcastBuyerSessionChange(verifiedBuyer);
        onVerified(verifiedBuyer);
      } catch {
        setVerifyError("Network error. Please try again.");
      } finally {
        setVerifying(false);
      }
    },
    [buyerSignInEnabled, onVerified]
  );

  const handleSelectSuggestion = (buyer: PublicBuyerSuggestion) => {
    setOpenDropdown(false);
    setSelectedBuyer(buyer);
    setVerifyError(null);
    setPassword("");
    setCallbackMode(false);
    setCallbackRef(null);
    setCallbackError(null);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!openDropdown || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      handleSelectSuggestion(suggestions[activeIndex]);
    } else if (e.key === "Escape") {
      setOpenDropdown(false);
    }
  };

  const handleSubmitCallback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBuyer) return;
    setSendingCallback(true);
    setCallbackError(null);
    try {
      const res = await fetch("/api/buyers/callback-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          buyerId: selectedBuyer.id,
          phone: callbackPhone,
          notes: callbackNotes,
          items: cartItems.map((it) => ({
            productId: it.productId,
            name: it.name,
            qty: it.qty,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCallbackError(
          sanitizeClientErrorMessage(data.error, "Unable to save callback request.")
        );
        return;
      }
      setCallbackRef(data.referenceCode || "SAVED");
      toast.success(data.message || "Callback request sent to distributor!");
    } catch {
      setCallbackError("Network error submitting callback request.");
    } finally {
      setSendingCallback(false);
    }
  };

  const resetSelection = () => {
    setSelectedBuyer(null);
    setPassword("");
    setVerifyError(null);
    setCallbackMode(false);
    setCallbackPhone("");
    setCallbackNotes("");
    setCallbackRef(null);
    setCallbackError(null);
  };

  return (
    <div className="space-y-4">
      {!buyerSignInEnabled && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900"
        >
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <p className="font-bold">Buyer sign-in is currently disabled</p>
            <p className="mt-0.5">
              Please contact Indrayani Distributor · अभी ग्राहक लॉग इन बंद है, कृपया डिस्ट्रीब्यूटर से
              संपर्क करें।
            </p>
          </div>
        </div>
      )}

      {!selectedBuyer ? (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="buyer-verify-search" className="text-xs font-bold text-slate-700">
              1. Select Shop / Hospital · अपनी दुकान या अस्पताल चुनें
            </Label>
            <div className="relative flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-500/20">
              <Search className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-teal-600" />
              <input
                ref={inputRef}
                id="buyer-verify-search"
                type="text"
                autoFocus={autoFocusSearch}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onFocus={() => {
                  if (suggestions.length > 0 || hasSearched) setOpenDropdown(true);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Type shop / hospital name · दुकान का नाम लिखें"
                role="combobox"
                aria-controls="buyer-verify-listbox"
                aria-autocomplete="list"
                aria-expanded={openDropdown}
                className="min-h-[44px] w-full bg-transparent px-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
              {loading ? (
                <Loader2 className="mr-3 h-4 w-4 animate-spin text-teal-600 shrink-0" />
              ) : query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setSuggestions([]);
                    setOpenDropdown(false);
                    inputRef.current?.focus();
                  }}
                  aria-label="Clear buyer search"
                  className="mr-1.5 flex min-h-[40px] min-w-[40px] items-center justify-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                >
                  <X className="h-4 w-4" />
                </button>
              ) : null}
            </div>
            <p className="text-[11px] text-slate-500">
              Type at least 2 letters · कम से कम 2 अक्षर टाइप करें
            </p>
          </div>

          {openDropdown && query.trim().length >= 2 && (
            <div
              id="buyer-verify-listbox"
              role="listbox"
              className="max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-sm"
            >
              {loading && suggestions.length === 0 ? (
                <div className="p-3 space-y-2">
                  <Skeleton className="h-10 w-full rounded-lg" />
                  <Skeleton className="h-10 w-full rounded-lg" />
                </div>
              ) : searchError ? (
                <div className="p-4 text-center space-y-1">
                  <p className="text-xs font-semibold text-red-700">Search Unavailable</p>
                  <p className="text-xs text-slate-600">{searchError}</p>
                </div>
              ) : suggestions.length === 0 ? (
                <div className="p-4 text-center space-y-2">
                  <p className="text-xs font-medium text-slate-600">
                    No matching buyer found for &quot;{query.trim()}&quot;.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setRegisterOpen(true)}
                    className="min-h-[44px] border-teal-200 text-teal-700 hover:bg-teal-50 text-xs"
                  >
                    <UserPlus className="h-4 w-4 mr-1.5" />
                    Not listed? Register · सूची में नहीं? रजिस्टर करें
                  </Button>
                </div>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {suggestions.map((item, idx) => {
                    const meta = TYPE_META[item.type] || TYPE_META.other;
                    const Icon = meta.icon;
                    const isActive = idx === activeIndex;
                    const locationText = [item.area, item.city].filter(Boolean).join(" · ");

                    return (
                      <li key={item.id} role="option" aria-selected={isActive}>
                        <button
                          type="button"
                          onClick={() => handleSelectSuggestion(item)}
                          onMouseEnter={() => setActiveIndex(idx)}
                          className={`flex min-h-[44px] w-full items-center justify-between gap-2 px-3 py-2.5 text-left transition ${
                            isActive ? "bg-teal-50" : "hover:bg-slate-50"
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="min-w-0">
                              <p className="truncate text-xs sm:text-sm font-semibold text-slate-900">
                                <HighlightMatch text={item.name} query={query} />
                              </p>
                              {locationText && (
                                <p className="flex items-center gap-1 truncate text-[11px] text-slate-500">
                                  <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                                  {locationText}
                                </p>
                              )}
                            </div>
                          </div>
                          <Badge
                            variant="outline"
                            className={`shrink-0 text-[10px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </Badge>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}

          <div className="pt-1 flex justify-start">
            <button
              type="button"
              onClick={() => setRegisterOpen(true)}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50/50 px-3 text-xs font-semibold text-teal-700 hover:bg-teal-50 transition"
            >
              <UserPlus className="h-4 w-4 shrink-0" />
              Not listed? Register · नया रजिस्ट्रेशन
            </button>
          </div>
        </>
      ) : (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-2 rounded-xl border border-teal-200 bg-teal-50/70 p-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700">
                Selected Account · चुना गया खाता
              </p>
              <p className="text-sm font-bold text-slate-900 truncate">{selectedBuyer.name}</p>
              <p className="text-xs text-slate-600">
                {[selectedBuyer.area, selectedBuyer.city].filter(Boolean).join(", ") ||
                  TYPE_META[selectedBuyer.type]?.label}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={resetSelection}
              className="min-h-[44px] text-xs font-semibold text-teal-800 hover:bg-teal-100"
            >
              Change · बदलें
            </Button>
          </div>

          {callbackRef ? (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 space-y-2 text-xs text-emerald-900">
              <div className="flex items-center gap-2 font-bold text-sm">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                Callback Request Saved ({callbackRef})
              </div>
              <p>
                Indrayani Distributor has received your callback request ({callbackPhone}). Our desk
                will call you back shortly with your shop access password.
              </p>
            </div>
          ) : callbackMode ? (
            <form onSubmit={handleSubmitCallback} className="space-y-3">
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 flex items-start gap-2">
                <PhoneCall className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Request Callback · कॉलबैक का अनुरोध करें</p>
                  <p className="mt-0.5">
                    Leave your mobile number and we will call you back to share access or confirm
                    your order.
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="callback-phone" className="text-xs font-bold text-slate-700">
                  Your 10-Digit Mobile Number · मोबाइल नंबर *
                </Label>
                <Input
                  id="callback-phone"
                  type="tel"
                  inputMode="numeric"
                  autoFocus
                  value={callbackPhone}
                  onChange={(e) => setCallbackPhone(e.target.value)}
                  placeholder="10-digit mobile"
                  className="min-h-[44px]"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="callback-notes" className="text-xs font-semibold text-slate-700">
                  Message / Urgent Notes · संदेश (optional)
                </Label>
                <Textarea
                  id="callback-notes"
                  rows={2}
                  value={callbackNotes}
                  onChange={(e) => setCallbackNotes(e.target.value)}
                  placeholder="Best time to call or delivery details..."
                  className="text-xs"
                />
              </div>

              {callbackError && (
                <p className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  {callbackError}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCallbackMode(false);
                    setCallbackError(null);
                  }}
                  className="min-h-[44px] text-xs font-semibold text-slate-600 hover:text-teal-700 underline"
                >
                  ← Back to password sign in
                </button>
                <Button
                  type="submit"
                  disabled={sendingCallback}
                  className="min-h-[44px] bg-teal-600 hover:bg-teal-700"
                >
                  {sendingCallback && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
                  Save &amp; Request Callback
                </Button>
              </div>
            </form>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitVerification(selectedBuyer, password);
              }}
              className="space-y-3"
            >
              <div className="space-y-1.5">
                <Label htmlFor="buyer-access-password" className="text-xs font-bold text-slate-700">
                  2. Access Password · एक्सेस पासवर्ड दर्ज करें
                </Label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-teal-600" />
                  <Input
                    id="buyer-access-password"
                    type={showPassword ? "text" : "password"}
                    autoFocus
                    disabled={!buyerSignInEnabled || verifying}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter buyer access password"
                    autoComplete="current-password"
                    className="min-h-[44px] pl-9 pr-11"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 flex h-9 w-9 items-center justify-center rounded-md text-slate-500 hover:bg-slate-100"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500">
                  Session stays active for 12 hours · यह सत्र 12 घंटे तक सक्रिय रहेगा
                </p>
              </div>

              {verifyError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700"
                >
                  {verifyError}
                </div>
              )}

              <Button
                type="submit"
                disabled={!buyerSignInEnabled || verifying || password.length === 0}
                className="min-h-[44px] w-full bg-teal-600 hover:bg-teal-700"
              >
                {verifying ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <ShieldCheck className="h-4 w-4 mr-1.5" />
                )}
                {submitLabel}
              </Button>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setCallbackMode(true);
                    setVerifyError(null);
                  }}
                  className="min-h-[44px] text-xs font-semibold text-teal-700 hover:underline"
                >
                  Need password? Request callback
                </button>
                <button
                  type="button"
                  onClick={() => setRegisterOpen(true)}
                  className="min-h-[44px] text-xs font-semibold text-slate-600 hover:text-teal-700 hover:underline"
                >
                  Not listed? Register
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <RegisterRequestModal
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        initialName={query.trim()}
      />
    </div>
  );
}
