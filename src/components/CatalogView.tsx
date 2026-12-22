"use client";

import { useMemo, useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { Filter, PackageOpen, RotateCcw, Search, SlidersHorizontal } from "lucide-react";
import { useStore } from "@/lib/store";
import { Product } from "@/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProductCard } from "@/components/ProductCard";
import { PrescriptionModal } from "@/components/PrescriptionModal";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 12;

type SortOption = "popularity" | "price-asc" | "price-desc" | "discount";
type PriceRange = "all" | "under-100" | "100-300" | "300-700" | "700-plus";

export function CatalogView({
  initialCategory = "all",
  pageTitle,
  pageDescription,
}: {
  initialCategory?: string;
  pageTitle?: string;
  pageDescription?: string;
}) {
  const searchParams = useSearchParams();
  const urlQuery = searchParams.get("q") || "";
  const urlSort = (searchParams.get("sort") as SortOption) || "popularity";

  const products = useStore((s) => s.products);
  const categories = useStore((s) => s.categories);
  const hasHydrated = useStore((s) => s.hasHydrated);

  const [query, setQuery] = useState(urlQuery);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [priceRange, setPriceRange] = useState<PriceRange>("all");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [rxOnlyFilter, setRxOnlyFilter] = useState<"all" | "otc" | "rx">("all");
  const [sortBy, setSortBy] = useState<SortOption>(urlSort);
  const [page, setPage] = useState(1);

  const [rxOpen, setRxOpen] = useState(false);
  const [rxProduct, setRxProduct] = useState<Product | null>(null);

  useEffect(() => {
    setQuery(urlQuery);
    setPage(1);
  }, [urlQuery]);

  useEffect(() => {
    setSelectedCategory(initialCategory);
    setPage(1);
  }, [initialCategory]);

  const activeCategoryObj = categories.find((c) => c.slug === selectedCategory);

  const filteredProducts = useMemo(() => {
    let list = products.filter((p) => p.active);

    if (selectedCategory !== "all") {
      list = list.filter((p) => p.categorySlug === selectedCategory);
    }

    if (query.trim()) {
      const q = query.toLowerCase().trim();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.shortDescription.toLowerCase().includes(q)
      );
    }

    if (inStockOnly) {
      list = list.filter((p) => p.stock > 0);
    }

    if (rxOnlyFilter === "otc") {
      list = list.filter((p) => !p.prescriptionRequired);
    } else if (rxOnlyFilter === "rx") {
      list = list.filter((p) => p.prescriptionRequired);
    }

    if (priceRange === "under-100") list = list.filter((p) => p.price < 100);
    if (priceRange === "100-300") list = list.filter((p) => p.price >= 100 && p.price <= 300);
    if (priceRange === "300-700") list = list.filter((p) => p.price > 300 && p.price <= 700);
    if (priceRange === "700-plus") list = list.filter((p) => p.price > 700);

    const sorted = [...list];
    if (sortBy === "price-asc") sorted.sort((a, b) => a.price - b.price);
    else if (sortBy === "price-desc") sorted.sort((a, b) => b.price - a.price);
    else if (sortBy === "discount") sorted.sort((a, b) => b.discountPercent - a.discountPercent);
    else sorted.sort((a, b) => b.popularity - a.popularity);

    return sorted;
  }, [products, selectedCategory, query, inStockOnly, rxOnlyFilter, priceRange, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filteredProducts.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedProducts = filteredProducts.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE
  );

  const resetFilters = () => {
    setQuery("");
    setSelectedCategory(initialCategory === "all" ? "all" : initialCategory);
    setPriceRange("all");
    setInStockOnly(false);
    setRxOnlyFilter("all");
    setSortBy("popularity");
    setPage(1);
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:py-8">
      {/* Page Title */}
      <div className="mb-6 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            {pageTitle || activeCategoryObj?.name || "All Medicines & Healthcare"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {pageDescription ||
              activeCategoryObj?.description ||
              "Browse genuine medicines, supplements, baby care, ayurveda & health devices."}
          </p>
        </div>
        <span className="text-xs font-semibold text-slate-500">
          Showing {filteredProducts.length} product{filteredProducts.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Filters & Sort Bar */}
      <div className="mb-6 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by name or brand..."
              className="pl-9 bg-white"
            />
          </div>

          <Select
            value={selectedCategory}
            onValueChange={(val) => {
              setSelectedCategory(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="bg-white">
              <Filter className="mr-2 h-4 w-4 text-teal-600" />
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {categories
                .filter((c) => c.active)
                .map((cat) => (
                  <SelectItem key={cat.id} value={cat.slug}>
                    {cat.name}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>

          <Select
            value={priceRange}
            onValueChange={(val: PriceRange) => {
              setPriceRange(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="bg-white">
              <SelectValue placeholder="Price Range" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Prices</SelectItem>
              <SelectItem value="under-100">Under ₹100</SelectItem>
              <SelectItem value="100-300">₹100 – ₹300</SelectItem>
              <SelectItem value="300-700">₹300 – ₹700</SelectItem>
              <SelectItem value="700-plus">Above ₹700</SelectItem>
            </SelectContent>
          </Select>

          <Select
            value={sortBy}
            onValueChange={(val: SortOption) => {
              setSortBy(val);
              setPage(1);
            }}
          >
            <SelectTrigger className="bg-white">
              <SlidersHorizontal className="mr-2 h-4 w-4 text-teal-600" />
              <SelectValue placeholder="Sort By" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="popularity">Sort: Popularity</SelectItem>
              <SelectItem value="price-asc">Price: Low to High</SelectItem>
              <SelectItem value="price-desc">Price: High to Low</SelectItem>
              <SelectItem value="discount">Highest Discount</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-2">
              <Switch
                id="in-stock-toggle"
                checked={inStockOnly}
                onCheckedChange={(val) => {
                  setInStockOnly(val);
                  setPage(1);
                }}
              />
              <Label htmlFor="in-stock-toggle" className="text-xs font-semibold cursor-pointer">
                In Stock Only
              </Label>
            </div>

            <div className="flex items-center gap-1.5">
              {(["all", "otc", "rx"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => {
                    setRxOnlyFilter(mode);
                    setPage(1);
                  }}
                  className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                    rxOnlyFilter === mode
                      ? "bg-teal-600 text-white"
                      : "bg-white border border-slate-200 text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {mode === "all" ? "All Items" : mode === "otc" ? "No Rx Needed" : "Rx Required"}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:underline"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset Filters
          </button>
        </div>
      </div>

      {/* Products Grid */}
      {!hasHydrated ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <Skeleton key={i} className="h-80 w-full rounded-xl" />
          ))}
        </div>
      ) : paginatedProducts.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-slate-50/50 py-16 text-center px-4">
          <PackageOpen className="h-12 w-12 text-slate-400" />
          <h3 className="mt-3 text-lg font-bold text-slate-900">
            No products match these filters
          </h3>
          <p className="mt-1 max-w-md text-sm text-slate-500">
            Try clearing your search or filters, or upload your doctor prescription and we will arrange it for you.
          </p>
          <div className="mt-5 flex gap-3">
            <Button variant="outline" onClick={resetFilters}>
              Clear Filters
            </Button>
            <Button
              variant="accent"
              onClick={() => {
                setRxProduct(null);
                setRxOpen(true);
              }}
            >
              Upload Prescription
            </Button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {paginatedProducts.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onUploadPrescription={(p) => {
                  setRxProduct(p);
                  setRxOpen(true);
                }}
              />
            ))}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="mt-8 flex items-center justify-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={safePage <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              {Array.from({ length: totalPages }).map((_, idx) => {
                const pNum = idx + 1;
                return (
                  <Button
                    key={pNum}
                    size="sm"
                    variant={pNum === safePage ? "default" : "outline"}
                    onClick={() => setPage(pNum)}
                  >
                    {pNum}
                  </Button>
                );
              })}
              <Button
                variant="outline"
                size="sm"
                disabled={safePage >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          )}
        </>
      )}

      <PrescriptionModal
        open={rxOpen}
        onOpenChange={setRxOpen}
        initialProduct={rxProduct}
      />
    </div>
  );
}
