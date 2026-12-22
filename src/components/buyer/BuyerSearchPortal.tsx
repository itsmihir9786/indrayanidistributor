"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Hospital,
  Loader2,
  LogOut,
  MapPin,
  Search,
  ShieldCheck,
  Stethoscope,
  Store,
  UserPlus,
  X,
} from "lucide-react";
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
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { RegisterRequestModal } from "@/components/buyer/RegisterRequestModal";
import type { BuyerType, PublicBuyerSuggestion } from "@/lib/supabase/types";

interface ActiveBuyerSession {
  buyerId: string;
  name: string;
  type: BuyerType;
  area: string | null;
  city: string | null;
}

const TYPE_META: Record<BuyerType, { label: string; icon: typeof Store; badgeClass: string }> = {
  medical: {
    label: "Medical Store",
    icon: Store,
    badgeClass: "bg-teal-50 text-teal-700 border-teal-200",
  },
  hospital: {
    label: "Hospital",
    icon: Hospital,
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  clinic: {
    label: "Clinic / Doctor",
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

export function BuyerSearchPortal() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [suggestions, setSuggestions] = useState<PublicBuyerSuggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [openDropdown, setOpenDropdown] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  const [requireVerification, setRequireVerification] = useState(true);
  const [activeBuyer, setActiveBuyer] = useState<ActiveBuyerSession | null>(null);
  const [loadingSession, setLoadingSession] = useState(true);

  const [selectedBuyer, setSelectedBuyer] = useState<PublicBuyerSuggestion | null>(null);
  const [verifyOpen, setVerifyOpen] = useState(false);
  const [last4, setLast4] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const [registerOpen, setRegisterOpen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Load current session & public settings
  useEffect(() => {
    let active = true;
    fetch("/api/buyers/session")
      .then((r) => r.json())
      .then((data) => {
        if (!active) return;
        setActiveBuyer(data.authenticated ? data.buyer : null);
        if (typeof data.settings?.requirePhoneVerification === "boolean") {
          setRequireVerification(data.settings.requirePhoneVerification);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingSession(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Close dropdown on outside click
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpenDropdown(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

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
          setSearchError(data.error || "Unable to connect to the database.");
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
    async (buyer: PublicBuyerSuggestion, digits?: string) => {
      setVerifying(true);
      setVerifyError(null);
      try {
        const res = await fetch("/api/buyers/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            buyerId: buyer.id,
            ...(digits ? { last4: digits } : {}),
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setVerifyError(data.error || "Verification failed");
          return;
        }
        setActiveBuyer(data.buyer);
        setVerifyOpen(false);
        setLast4("");
        toast.success(`Welcome, ${data.buyer.name}!`);
        router.push("/catalog");
      } catch {
        setVerifyError("Network error. Please try again.");
      } finally {
        setVerifying(false);
      }
    },
    [router]
  );

  const handleSelectSuggestion = (buyer: PublicBuyerSuggestion) => {
    setOpenDropdown(false);
    setSelectedBuyer(buyer);
    setVerifyError(null);
    setLast4("");

    if (!requireVerification) {
      submitVerification(buyer);
      return;
    }

    setVerifyOpen(true);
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

  const handleLogoutBuyer = async () => {
    await fetch("/api/buyers/logout", { method: "POST" });
    setActiveBuyer(null);
    toast.info("Switched buyer account");
  };

  return (
    <div className="mx-auto w-full max-w-2xl">
      {/* Active Verified Buyer Banner */}
      {!loadingSession && activeBuyer && (
        <div className="mb-6 rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 shadow-sm">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">
                  Verified Account
                </p>
                <p className="text-base font-extrabold text-slate-900">{activeBuyer.name}</p>
                <p className="text-xs text-slate-600">
                  {[activeBuyer.area, activeBuyer.city].filter(Boolean).join(", ") ||
                    TYPE_META[activeBuyer.type]?.label}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button asChild size="sm" className="bg-teal-600 hover:bg-teal-700">
                <Link href="/catalog">
                  Browse Catalogue
                  <ArrowRight className="h-4 w-4 ml-1" />
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/my-orders">My Orders</Link>
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={handleLogoutBuyer}
                className="text-slate-600 hover:text-red-600"
              >
                <LogOut className="h-3.5 w-3.5 mr-1" />
                Switch
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Google-Style Buyer Search Box */}
      <div ref={containerRef} className="relative">
        <div className="relative flex items-center rounded-2xl border-2 border-teal-600/25 bg-white shadow-lg shadow-teal-900/5 transition focus-within:border-teal-600 focus-within:ring-4 focus-within:ring-teal-500/15">
          <Search className="pointer-events-none ml-4 h-5 w-5 shrink-0 text-teal-600" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => {
              if (suggestions.length > 0 || hasSearched) setOpenDropdown(true);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Enter your name or shop/hospital name"
            role="combobox"
            aria-controls="buyer-search-listbox"
            aria-label="Enter your name or shop/hospital name"
            aria-autocomplete="list"
            aria-expanded={openDropdown}
            className="h-14 sm:h-16 w-full bg-transparent px-3.5 text-base sm:text-lg font-medium text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {loading ? (
            <Loader2 className="mr-4 h-5 w-5 animate-spin text-teal-600 shrink-0" />
          ) : query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                setSuggestions([]);
                setOpenDropdown(false);
                inputRef.current?.focus();
              }}
              aria-label="Clear search"
              className="mr-3 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="h-4 w-4" />
            </button>
          ) : null}
        </div>

        <p className="mt-2 text-center text-xs text-slate-500">
          Type at least 2 letters (e.g. <em>&quot;shree med&quot;</em>,{" "}
          <em>&quot;city hosp&quot;</em>) · Apne medical shop ya hospital ka naam likhein
        </p>

        {/* Autocomplete Dropdown (max 8 suggestions) */}
        {openDropdown && query.trim().length >= 2 && (
          <div
            id="buyer-search-listbox"
            role="listbox"
            className="absolute left-0 right-0 top-[4.25rem] z-50 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
          >
            {loading && suggestions.length === 0 ? (
              <div className="p-4 space-y-2.5">
                <Skeleton className="h-10 w-full rounded-xl" />
                <Skeleton className="h-10 w-full rounded-xl" />
              </div>
            ) : searchError ? (
              <div className="p-5 text-center space-y-2">
                <p className="text-sm font-semibold text-red-700">Database Search Unavailable</p>
                <p className="text-xs text-slate-600 break-words">{searchError}</p>
              </div>
            ) : suggestions.length === 0 ? (
              <div className="p-6 text-center space-y-3">
                <p className="text-sm font-medium text-slate-600">
                  No matching buyer found for &quot;{query.trim()}&quot;.
                </p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setOpenDropdown(false);
                    setRegisterOpen(true);
                  }}
                  className="border-teal-200 text-teal-700 hover:bg-teal-50"
                >
                  <UserPlus className="h-4 w-4 mr-1.5" />
                  Not listed? Request registration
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
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition ${
                          isActive ? "bg-teal-50" : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
                            <Icon className="h-4 w-4" />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm sm:text-base font-semibold text-slate-900">
                              <HighlightMatch text={item.name} query={query} />
                            </p>
                            {locationText && (
                              <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                                <MapPin className="h-3 w-3 shrink-0 text-slate-400" />
                                {locationText}
                              </p>
                            )}
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className={`shrink-0 text-[11px] font-semibold ${meta.badgeClass}`}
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
      </div>

      {/* Not listed CTA */}
      <div className="mt-5 flex justify-center">
        <button
          type="button"
          onClick={() => setRegisterOpen(true)}
          className="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-teal-700 shadow-xs transition hover:border-teal-300 hover:bg-teal-50"
        >
          <UserPlus className="h-4 w-4" />
          Not listed? Request registration (Naya account banayein)
        </button>
      </div>

      {/* Last-4-Digit Verification Modal */}
      <Dialog open={verifyOpen} onOpenChange={setVerifyOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-teal-600" />
              Verify Your Account
            </DialogTitle>
            <DialogDescription>
              Apne registered mobile number ke aakhri 4 ank daalein (Enter the last 4 digits of your
              registered phone number).
            </DialogDescription>
          </DialogHeader>

          {selectedBuyer && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitVerification(selectedBuyer, last4);
              }}
              className="space-y-4"
            >
              <div className="rounded-xl border border-teal-100 bg-teal-50/70 p-3.5">
                <p className="text-sm font-bold text-slate-900">{selectedBuyer.name}</p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {[selectedBuyer.area, selectedBuyer.city].filter(Boolean).join(", ") ||
                    TYPE_META[selectedBuyer.type]?.label}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="verify-last4"
                  className="block text-xs font-semibold uppercase tracking-wide text-slate-700"
                >
                  Last 4 Digits of Registered Mobile
                </label>
                <Input
                  id="verify-last4"
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]{4}"
                  maxLength={4}
                  autoFocus
                  value={last4}
                  onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="• • • •"
                  className="h-12 text-center text-2xl font-bold tracking-[0.5em]"
                  required
                />
              </div>

              {verifyError && (
                <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs font-medium text-red-700 space-y-2">
                  <p>{verifyError}</p>
                  {verifyError.includes("No mobile number") && (
                    <button
                      type="button"
                      onClick={() => {
                        setVerifyOpen(false);
                        setRegisterOpen(true);
                      }}
                      className="font-bold text-teal-700 underline"
                    >
                      Submit registration / update request →
                    </button>
                  )}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setVerifyOpen(false)}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  disabled={verifying || last4.length !== 4}
                  className="bg-teal-600 hover:bg-teal-700"
                >
                  {verifying && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
                  Verify & Open Catalogue
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Registration Request Modal */}
      <RegisterRequestModal
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        initialName={query.trim()}
      />
    </div>
  );
}
