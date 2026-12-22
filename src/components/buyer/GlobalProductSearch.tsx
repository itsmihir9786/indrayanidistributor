"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Search, X } from "lucide-react";
import { UNCATEGORISED_CATEGORY } from "@/lib/categories/constants";
import type { PublicProduct } from "@/lib/supabase/types";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function GlobalProductSearch({
  initialQuery = "",
  placeholder = "Search all medicines, salts, injections, companies...",
  size = "md",
  showSubmitButton = false,
  submitLabel = "Search Catalogue",
  onSubmitted,
  className,
}: {
  initialQuery?: string;
  placeholder?: string;
  size?: "sm" | "md" | "hero";
  showSubmitButton?: boolean;
  submitLabel?: string;
  onSubmitted?: (query: string) => void;
  className?: string;
}) {
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [suggestions, setSuggestions] = useState<PublicProduct[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/products/search?q=${encodeURIComponent(q)}&pageSize=8`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = await res.json();
        setSuggestions(Array.isArray(data.products) ? data.products : []);
      } catch {
        // Ignore aborted or transient errors
      }
    }, 150);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const navigateSearch = (rawQuery: string) => {
    const q = rawQuery.trim();
    setShowDropdown(false);
    if (onSubmitted) {
      onSubmitted(q);
    }
    if (q) {
      router.push(`/catalog?q=${encodeURIComponent(q)}`);
    } else {
      router.push("/catalog");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    navigateSearch(query);
  };

  const isHero = size === "hero";
  const isSm = size === "sm";

  return (
    <div ref={wrapRef} className={cn("relative", className)}>
      <form
        onSubmit={handleSubmit}
        className={cn(
          isHero
            ? "flex flex-col sm:flex-row gap-2 rounded-2xl border-2 border-teal-600/25 bg-white p-2 shadow-lg shadow-teal-900/5 focus-within:border-teal-600 focus-within:ring-4 focus-within:ring-teal-500/15"
            : "flex items-center gap-2 rounded-xl border border-slate-200 bg-white focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-500/15",
          !isHero && (isSm ? "h-10 px-2.5" : "h-11 px-3 shadow-xs")
        )}
      >
        <div className="relative flex flex-1 items-center min-w-0">
          <Search
            className={cn(
              "pointer-events-none shrink-0 text-teal-600",
              isHero ? "ml-3 h-5 w-5" : "h-4 w-4"
            )}
          />
          <input
            type="search"
            name="q"
            value={query}
            onFocus={() => {
              if (suggestions.length > 0) setShowDropdown(true);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setShowDropdown(true);
            }}
            aria-label="Search all medicines, salts, injections, or company"
            placeholder={placeholder}
            className={cn(
              "w-full bg-transparent text-slate-900 placeholder:text-slate-400 focus:outline-none",
              isHero
                ? "min-h-[44px] px-3 text-sm sm:text-base font-medium"
                : isSm
                  ? "h-9 px-2 text-xs font-medium"
                  : "h-10 px-2.5 text-sm font-medium"
            )}
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => {
                setQuery("");
                setSuggestions([]);
                setShowDropdown(false);
              }}
              className="p-1 text-slate-400 hover:text-slate-600"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {showSubmitButton && (
          <Button
            type="submit"
            className={cn(
              "bg-teal-600 font-bold hover:bg-teal-700 shrink-0",
              isHero ? "min-h-[44px] rounded-xl px-5 text-sm" : "h-8 rounded-lg px-3 text-xs"
            )}
          >
            {submitLabel}
            <ArrowRight className="h-4 w-4 ml-1.5" />
          </Button>
        )}
      </form>

      {showDropdown && query.trim().length >= 2 && suggestions.length > 0 && (
        <div
          className={cn(
            "absolute left-0 right-0 z-50 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl",
            isHero ? "top-[calc(100%+6px)]" : "top-[calc(100%+4px)]"
          )}
        >
          <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
            {suggestions.map((s) => {
              const safeCategory =
                s.category &&
                s.category.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
                  ? s.category
                  : null;
              return (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => navigateSearch(s.name)}
                    className="flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left text-xs hover:bg-teal-50 transition"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="truncate font-bold text-slate-900">{s.name}</span>
                        {safeCategory && (
                          <span className="inline-flex shrink-0 items-center rounded-md border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-[10px] font-semibold text-teal-800">
                            {safeCategory}
                          </span>
                        )}
                      </div>
                      {(s.company || s.pack) && (
                        <p className="mt-0.5 truncate text-[11px] text-slate-500">
                          {[s.company, s.pack].filter(Boolean).join(" · ")}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-[11px] font-semibold text-teal-700">
                      {s.stock_status === "out_of_stock"
                        ? "Out of stock"
                        : s.stock_status === "limited"
                          ? "Limited stock"
                          : "In stock"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() => navigateSearch(query)}
            className="flex w-full items-center justify-between border-t border-slate-100 bg-slate-50 px-3.5 py-2 text-xs font-bold text-teal-700 hover:bg-teal-50"
          >
            <span>See all results for &ldquo;{query.trim()}&rdquo;</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
