"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Filter,
  Info,
  MessageSquarePlus,
  Minus,
  Package,
  Plus,
  Search,
  ShoppingCart,
  UserCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { CategoryIcon } from "@/components/buyer/CategoryIcon";
import { CategoryTileGrid } from "@/components/buyer/CategoryTileGrid";
import { GlobalProductSearch } from "@/components/buyer/GlobalProductSearch";
import {
  CATEGORY_METADATA,
  getCategoryMeta,
  ORDERED_CATEGORIES,
  UNCATEGORISED_CATEGORY,
} from "@/lib/categories/constants";
import type { PublicCategoryTile } from "@/lib/categories/counts";
import { useB2BCart } from "@/lib/cart/store";
import type { ProductSortOption } from "@/lib/products/search";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import { cn, formatINR } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { PublicProduct, StockStatus } from "@/lib/supabase/types";

interface BuyerInfo {
  buyerId: string;
  name: string;
  area: string | null;
  city: string | null;
}

const STOCK_BADGE: Record<StockStatus, { label: string; className: string }> = {
  in_stock: {
    label: "In Stock",
    className: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  limited: {
    label: "Limited Stock",
    className: "bg-amber-50 text-amber-800 border-amber-200",
  },
  out_of_stock: {
    label: "Out of Stock",
    className: "bg-red-50 text-red-700 border-red-200",
  },
};

const PAGE_SIZE = 40;

const DEFAULT_CATEGORY_TILES: PublicCategoryTile[] = CATEGORY_METADATA.map((c) => ({
  ...c,
  inStockCount: 0,
}));

export function CatalogClient({
  initialQuery = "",
  initialCategory = "",
  initialShowAll = false,
  categoryTiles = DEFAULT_CATEGORY_TILES,
}: {
  initialQuery?: string;
  initialCategory?: string;
  initialShowAll?: boolean;
  categoryTiles?: PublicCategoryTile[];
}) {
  const safeInitialCategory =
    initialCategory &&
    initialCategory.trim().toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
      ? initialCategory
      : "";

  const isCategoryMode = Boolean(safeInitialCategory);
  const isSearchMode = Boolean(initialQuery.trim()) && !isCategoryMode;
  const shouldLoadProducts = isCategoryMode || isSearchMode || initialShowAll;

  const addItem = useB2BCart((s) => s.addItem);
  const setDrawerOpen = useB2BCart((s) => s.setDrawerOpen);
  const cartItems = useB2BCart((s) => s.items);

  const [buyer, setBuyer] = useState<BuyerInfo | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  // Scoped search inside category / all-products view
  const [scopedQuery, setScopedQuery] = useState(isCategoryMode ? "" : initialQuery);
  const [debouncedScopedQuery, setDebouncedScopedQuery] = useState(
    isCategoryMode ? "" : initialQuery.trim()
  );

  const [company, setCompany] = useState("");
  const [hideOutOfStock, setHideOutOfStock] = useState(isCategoryMode);
  const [sort, setSort] = useState<ProductSortOption>(
    isCategoryMode ? "name_asc" : "relevance"
  );
  const [page, setPage] = useState(1);

  const [companies, setCompanies] = useState<string[]>([]);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [showRates, setShowRates] = useState(false);
  const [ratesRequireVerification, setRatesRequireVerification] = useState(true);
  const [loading, setLoading] = useState(shouldLoadProducts);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [qtyInputs, setQtyInputs] = useState<Record<string, number>>({});

  const activeCategoryMeta = useMemo(
    () => (safeInitialCategory ? getCategoryMeta(safeInitialCategory) : null),
    [safeInitialCategory]
  );

  const otherCategories = useMemo(() => {
    const withStock = categoryTiles.filter(
      (t) =>
        t.name !== safeInitialCategory &&
        t.name.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase() &&
        t.inStockCount > 0
    );
    const pool =
      withStock.length > 0
        ? withStock
        : categoryTiles.filter(
            (t) =>
              t.name !== safeInitialCategory &&
              t.name.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
          );
    return pool.slice(0, 6);
  }, [categoryTiles, safeInitialCategory]);

  // Load buyer session + category-scoped companies
  useEffect(() => {
    fetch("/api/buyers/session")
      .then((r) => r.json())
      .then((data) => {
        setBuyer(data.authenticated ? data.buyer : null);
      })
      .catch(() => {})
      .finally(() => setSessionLoaded(true));

    if (shouldLoadProducts) {
      const facetUrl = safeInitialCategory
        ? `/api/products/facets?category=${encodeURIComponent(safeInitialCategory)}`
        : "/api/products/facets";
      fetch(facetUrl)
        .then((r) => r.json())
        .then((data) => {
          if (Array.isArray(data.companies)) setCompanies(data.companies);
        })
        .catch(() => {});
    }
  }, [safeInitialCategory, shouldLoadProducts]);

  // Debounce scoped search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedScopedQuery(scopedQuery.trim());
      setPage(1);
    }, 220);
    return () => clearTimeout(timer);
  }, [scopedQuery]);

  const fetchCatalog = useCallback(async () => {
    if (!shouldLoadProducts) {
      setLoading(false);
      setProducts([]);
      setTotalCount(0);
      return;
    }

    setLoading(true);
    setErrorMsg(null);
    try {
      const effectiveQuery = isCategoryMode
        ? debouncedScopedQuery
        : debouncedScopedQuery || initialQuery.trim();

      const sp = new URLSearchParams({
        q: effectiveQuery,
        company,
        category: safeInitialCategory,
        hideOutOfStock: hideOutOfStock ? "true" : "false",
        sort,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });

      const res = await fetch(`/api/products/search?${sp.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(
          sanitizeClientErrorMessage(data.error, "Catalogue is temporarily unavailable.")
        );
        setProducts([]);
        return;
      }
      setProducts(data.products || []);
      setTotalCount(data.totalCount || 0);
      setShowRates(Boolean(data.showRates));
      setRatesRequireVerification(Boolean(data.ratesRequireVerification));
    } catch {
      setErrorMsg("Unable to connect to server. Please check your connection.");
    } finally {
      setLoading(false);
    }
  }, [
    shouldLoadProducts,
    isCategoryMode,
    debouncedScopedQuery,
    initialQuery,
    company,
    safeInitialCategory,
    hideOutOfStock,
    sort,
    page,
  ]);

  useEffect(() => {
    fetchCatalog();
  }, [fetchCatalog]);

  useEffect(() => {
    const onUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<BuyerInfo | null>).detail ?? null;
      setBuyer(detail);
      if (shouldLoadProducts) {
        fetchCatalog();
      }
    };
    window.addEventListener("indrayani:buyer-updated", onUpdated);
    return () => window.removeEventListener("indrayani:buyer-updated", onUpdated);
  }, [fetchCatalog, shouldLoadProducts]);

  const totalPages = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const totalCartCount = cartItems.reduce((sum, i) => sum + i.qty, 0);

  const handleAdd = (p: PublicProduct) => {
    const qty = qtyInputs[p.id] || 1;
    addItem(p, qty);
    toast.success(`Added ${p.name} (Qty: ${qty}) to order`);
  };

  const adjustQty = (productId: string, delta: number) => {
    setQtyInputs((prev) => {
      const next = Math.max(1, Math.min(10000, (prev[productId] ?? 1) + delta));
      return { ...prev, [productId]: next };
    });
  };

  const buyerBanner = sessionLoaded &&
    (buyer ? (
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs sm:text-sm">
        <div className="flex items-center gap-2 text-emerald-900">
          <UserCheck className="h-4 w-4 text-emerald-600 shrink-0" />
          <span>
            Ordering as <strong>{buyer.name}</strong>
            {buyer.city ? ` (${buyer.city})` : ""}
          </span>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={() => setDrawerOpen(true)}
          className="bg-teal-600 hover:bg-teal-700 h-9 text-xs shrink-0"
        >
          <ShoppingCart className="h-3.5 w-3.5 mr-1.5" />
          Order Cart ({totalCartCount})
        </Button>
      </div>
    ) : (
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-3 text-xs sm:text-sm text-teal-900">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 text-teal-600 shrink-0" />
          <span>
            {ratesRequireVerification
              ? "Browse and add items freely. Trade rates unlock once you sign in or verify your shop on the cart page."
              : "Browse and add items freely. Verify your shop on the cart page when placing your order."}
          </span>
        </div>
        <Button
          asChild
          variant="outline"
          className="border-teal-300 bg-white min-h-[44px] text-xs shrink-0"
        >
          <Link href="/cart">Go to Order Cart ({totalCartCount}) →</Link>
        </Button>
      </div>
    ));

  // DEFAULT /catalog VIEW: Categories first, NO full product list loaded
  if (!shouldLoadProducts) {
    return (
      <div className="mx-auto max-w-7xl px-3 sm:px-4 py-6 space-y-6">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500">
          <Link href="/" className="hover:text-teal-700 font-medium">
            Home
          </Link>
          <span>/</span>
          <span className="font-semibold text-slate-800">Catalogue</span>
        </nav>

        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-teal-700">
            Search Full Catalogue
          </p>
          <GlobalProductSearch
            size="md"
            showSubmitButton
            submitLabel="Search"
            placeholder="Search all medicines, injections, salts, or companies..."
          />
        </div>

        {buyerBanner}

        <div className="space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
                Choose a category
              </h1>
              <p className="mt-1 text-xs sm:text-sm text-slate-500">
                Select one of the {ORDERED_CATEGORIES.length} product categories below to browse
                items and in-stock availability.
              </p>
            </div>
            <Link
              href="/catalog?all=1"
              className="inline-flex items-center text-xs font-semibold text-slate-500 hover:text-teal-700 hover:underline self-start sm:self-auto"
            >
              View all products <ArrowRight className="h-3.5 w-3.5 ml-1" />
            </Link>
          </div>

          <CategoryTileGrid tiles={categoryTiles} variant="clean" />
        </div>
      </div>
    );
  }

  const pageHeading = isCategoryMode
    ? safeInitialCategory
    : isSearchMode
      ? `Search results for "${initialQuery.trim()}"`
      : "All Products";

  const hasScopedFilters = Boolean(
    scopedQuery.trim() || company || (isCategoryMode ? !hideOutOfStock : hideOutOfStock)
  );

  return (
    <div className="mx-auto max-w-7xl px-3 sm:px-4 py-5 sm:py-6 space-y-4">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
        <Link href="/" className="hover:text-teal-700 font-medium">
          Home
        </Link>
        <span>/</span>
        <Link href="/catalog" className="hover:text-teal-700 font-medium">
          Catalogue
        </Link>
        <span>/</span>
        <span className="font-semibold text-slate-900">
          {isCategoryMode ? safeInitialCategory : isSearchMode ? "Search" : "All products"}
        </span>
      </nav>

      {/* Top Heading + Back to categories */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          {activeCategoryMeta && (
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-teal-200 bg-teal-50 text-teal-700">
              <CategoryIcon iconKey={activeCategoryMeta.iconKey} className="h-5 w-5" />
            </span>
          )}
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{pageHeading}</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              {loading
                ? "Loading products..."
                : `${totalCount} ${totalCount === 1 ? "product" : "products"} found`}
              {isCategoryMode && hideOutOfStock ? " (in-stock & limited)" : ""}
            </p>
          </div>
        </div>

        <Button
          asChild
          variant="outline"
          size="sm"
          className="min-h-[44px] self-start sm:self-auto bg-white border-slate-200 text-slate-700 hover:border-teal-400 hover:text-teal-800"
        >
          <Link href="/catalog">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to categories
          </Link>
        </Button>
      </div>

      {/* Horizontal Scrollable Category Chip Bar */}
      <div
        aria-label="Quick category switch"
        className="flex items-center gap-1.5 overflow-x-auto pb-1.5 -mx-3 px-3 sm:mx-0 sm:px-0"
      >
        {categoryTiles
          .filter((t) => t.name.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase())
          .map((tile) => {
            const isActive = tile.name === safeInitialCategory;
            return (
              <Link
                key={tile.slug}
                href={`/catalog?category=${encodeURIComponent(tile.slug)}`}
                className={cn(
                  "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap",
                  isActive
                    ? "border-teal-600 bg-teal-600 text-white shadow-xs"
                    : "border-slate-200 bg-white text-slate-700 hover:border-teal-400 hover:bg-teal-50/50 hover:text-teal-800"
                )}
              >
                <span>{tile.name}</span>
                <span
                  className={cn(
                    "rounded-full px-1.5 py-0.2 text-[10px] font-bold",
                    isActive ? "bg-teal-700 text-white" : "bg-slate-100 text-slate-600"
                  )}
                >
                  {tile.inStockCount}
                </span>
              </Link>
            );
          })}
      </div>

      {buyerBanner}

      {/* Scoped Search, Company, In-stock Toggle, and Sorting */}
      <div className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-1 gap-2.5 md:grid-cols-12 md:items-center">
          {/* Search input */}
          <div className="relative md:col-span-5">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-teal-600" />
            <Input
              type="search"
              value={scopedQuery}
              onChange={(e) => setScopedQuery(e.target.value)}
              aria-label={
                isCategoryMode
                  ? `Search inside ${safeInitialCategory}`
                  : "Filter products"
              }
              placeholder={
                isCategoryMode
                  ? `Search within ${safeInitialCategory}...`
                  : "Refine search results..."
              }
              className="h-11 pl-9 pr-9 text-sm"
            />
            {scopedQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setScopedQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {/* Company filter */}
          <div className="md:col-span-3">
            <select
              value={company}
              onChange={(e) => {
                setCompany(e.target.value);
                setPage(1);
              }}
              aria-label="Filter by company"
              className="h-11 w-full rounded-md border border-input bg-white px-3 text-xs font-medium"
            >
              <option value="">All Companies ({companies.length})</option>
              {companies.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Sort selector */}
          <div className="md:col-span-2">
            <select
              value={sort}
              onChange={(e) => {
                setSort(e.target.value as ProductSortOption);
                setPage(1);
              }}
              aria-label="Sort products"
              className="h-11 w-full rounded-md border border-input bg-white px-3 text-xs font-medium"
            >
              {!isCategoryMode && <option value="relevance">Sort: Relevance</option>}
              <option value="name_asc">Name (A–Z)</option>
              <option value="name_desc">Name (Z–A)</option>
              {showRates && <option value="rate_asc">Rate: Low to High</option>}
              {showRates && <option value="rate_desc">Rate: High to Low</option>}
            </select>
          </div>

          {/* In-stock toggle */}
          <div className="md:col-span-2">
            <button
              type="button"
              role="switch"
              aria-checked={hideOutOfStock}
              onClick={() => {
                setHideOutOfStock((v) => !v);
                setPage(1);
              }}
              className={cn(
                "flex h-11 w-full items-center justify-between gap-2 rounded-md border px-3 text-xs font-semibold transition",
                hideOutOfStock
                  ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
              )}
            >
              <span>In-stock only</span>
              <span
                className={cn(
                  "inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition",
                  hideOutOfStock ? "bg-emerald-600 justify-end" : "bg-slate-300 justify-start"
                )}
              >
                <span className="h-4 w-4 rounded-full bg-white shadow-xs" />
              </span>
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <Filter className="h-3.5 w-3.5 text-teal-600" />
            <span>
              {loading
                ? "Loading products..."
                : `Showing ${products.length} of ${totalCount} items (40 per page)`}
            </span>
          </div>
          {hasScopedFilters && (
            <button
              type="button"
              onClick={() => {
                setScopedQuery("");
                setCompany("");
                setHideOutOfStock(isCategoryMode);
                setSort(isCategoryMode ? "name_asc" : "relevance");
                setPage(1);
              }}
              className="font-semibold text-teal-700 hover:underline"
            >
              Reset filters
            </button>
          )}
        </div>
      </div>

      {/* Error State */}
      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* Product Grid or Empty State */}
      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 9 }).map((_, idx) => (
            <Skeleton key={idx} className="h-44 w-full rounded-2xl" />
          ))}
        </div>
      ) : products.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white px-5 py-10 text-center space-y-5">
          <div className="space-y-2">
            <Package className="mx-auto h-10 w-10 text-slate-300" />
            <h2 className="text-lg font-extrabold text-slate-900">
              No items available right now
            </h2>
            <p className="mx-auto max-w-md text-xs sm:text-sm text-slate-500">
              {isCategoryMode && !scopedQuery && !company && hideOutOfStock
                ? `There are currently no in-stock items in ${safeInitialCategory}. You can request supply directly or browse another category.`
                : "No matching products found with the selected filters."}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <Button asChild className="min-h-[44px] bg-teal-600 hover:bg-teal-700 text-xs font-bold">
              <Link href="/contact">
                <MessageSquarePlus className="h-4 w-4 mr-1.5" />
                Request this medicine
              </Link>
            </Button>
            {hideOutOfStock && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setHideOutOfStock(false);
                  setPage(1);
                }}
                className="min-h-[44px] text-xs font-semibold"
              >
                Show out-of-stock items
              </Button>
            )}
            {(scopedQuery || company) && (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setScopedQuery("");
                  setCompany("");
                  setPage(1);
                }}
                className="min-h-[44px] text-xs font-semibold"
              >
                Clear search filters
              </Button>
            )}
          </div>

          {otherCategories.length > 0 && (
            <div className="border-t border-slate-100 pt-5 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-500">
                Browse other categories
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                {otherCategories.map((cat) => (
                  <Link
                    key={cat.slug}
                    href={`/catalog?category=${encodeURIComponent(cat.slug)}`}
                    className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-teal-400 hover:bg-teal-50 hover:text-teal-800 transition"
                  >
                    <span>{cat.name}</span>
                    <span className="text-[10px] font-bold text-slate-500">
                      ({cat.inStockCount})
                    </span>
                  </Link>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => {
            const stockMeta = STOCK_BADGE[p.stock_status] || STOCK_BADGE.in_stock;
            const qty = qtyInputs[p.id] ?? 1;
            const inCart = cartItems.find((i) => i.productId === p.id);
            const safeRowCategory =
              p.category &&
              p.category.toLowerCase() !== UNCATEGORISED_CATEGORY.toLowerCase()
                ? p.category
                : null;

            return (
              <div
                key={p.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-4 shadow-xs transition hover:border-teal-300"
              >
                <div className="space-y-2.5">
                  <div className="flex items-start gap-3">
                    <Link
                      href={`/product/${p.id}`}
                      className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-slate-200/80 bg-slate-50"
                      aria-label={`View ${p.name}`}
                    >
                      {p.image_thumb_url || p.image_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.image_thumb_url || p.image_url || ""}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Package className="h-6 w-6 text-slate-300" />
                      )}
                    </Link>

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/product/${p.id}`}
                          className="text-sm font-extrabold text-slate-900 leading-snug hover:text-teal-700 hover:underline"
                        >
                          {p.name}
                        </Link>
                        <Badge
                          variant="outline"
                          className={`shrink-0 text-[10px] font-bold ${stockMeta.className}`}
                        >
                          {stockMeta.label}
                        </Badge>
                      </div>

                      <p className="text-xs text-slate-600">
                        <span className="font-semibold text-slate-800">
                          {p.company || "Generic"}
                        </span>
                        {p.pack ? ` · Pack: ${p.pack}` : ""}
                      </p>
                    </div>
                  </div>

                  {safeRowCategory && (
                    <p className="text-[11px] font-semibold text-teal-800">
                      <span className="inline-flex items-center rounded-md border border-teal-200/80 bg-teal-50/70 px-1.5 py-0.5">
                        {safeRowCategory}
                      </span>
                    </p>
                  )}

                  <div className="flex items-baseline justify-between pt-1 border-t border-slate-100">
                    <div>
                      {showRates && p.rate !== null ? (
                        p.mrp && p.rate > p.mrp ? (
                          <div className="space-y-0.5">
                            <span className="text-xs font-semibold text-amber-700">
                              Verify rate with distributor
                            </span>
                            <p className="text-[11px] text-slate-400">MRP {formatINR(p.mrp)}</p>
                          </div>
                        ) : (
                          <div className="flex items-baseline gap-2">
                            <span className="text-base font-extrabold text-teal-700">
                              {formatINR(p.rate)}
                            </span>
                            {p.mrp && p.mrp > p.rate && (
                              <span className="text-xs text-slate-400 line-through">
                                MRP {formatINR(p.mrp)}
                              </span>
                            )}
                          </div>
                        )
                      ) : (
                        <span className="text-xs font-semibold text-teal-700">
                          {ratesRequireVerification ? "Sign in to view rate" : "Rate on confirmation"}
                          {p.mrp ? ` (MRP ${formatINR(p.mrp)})` : ""}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400">GST {p.gst_percent}%</span>
                  </div>
                </div>

                {/* Quantity Stepper + Add to Order */}
                <div className="mt-3 flex items-center gap-2 pt-2">
                  <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50/60">
                    <button
                      type="button"
                      onClick={() => adjustQty(p.id, -1)}
                      aria-label={`Decrease quantity for ${p.name}`}
                      className="flex h-10 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-l-lg"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={10000}
                      value={qty}
                      onChange={(e) =>
                        setQtyInputs((prev) => ({
                          ...prev,
                          [p.id]: Math.max(1, Math.min(10000, Number(e.target.value) || 1)),
                        }))
                      }
                      aria-label={`Quantity for ${p.name}`}
                      className="h-10 w-12 bg-white text-center text-xs font-bold text-slate-900 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => adjustQty(p.id, 1)}
                      aria-label={`Increase quantity for ${p.name}`}
                      className="flex h-10 w-8 items-center justify-center text-slate-600 hover:bg-slate-100 rounded-r-lg"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      p.stock_status === "out_of_stock" ||
                      Boolean(p.mrp && p.rate !== null && p.rate > p.mrp)
                    }
                    onClick={() => handleAdd(p)}
                    className="flex-1 min-h-[44px] bg-teal-600 hover:bg-teal-700 text-xs font-bold"
                  >
                    {inCart ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 mr-1 shrink-0" />
                        Add More ({inCart.qty})
                      </>
                    ) : (
                      <>
                        <Plus className="h-3.5 w-3.5 mr-1 shrink-0" />
                        Add to Order
                      </>
                    )}
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Pagination (40 per page) */}
      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2 pt-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1 || loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="min-h-[44px]"
          >
            <ChevronLeft className="h-4 w-4 mr-1" />
            Prev
          </Button>
          <span className="text-xs font-semibold text-slate-600 px-2">
            Page {page} of {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages || loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="min-h-[44px]"
          >
            Next
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
      )}
    </div>
  );
}
