"use client";

import { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Edit3,
  ImageOff,
  ImagePlus,
  Loader2,
  Plus,
  Search,
  Tags,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ALL_CATEGORY_NAMES,
  LOW_CONFIDENCE_THRESHOLD,
  ORDERED_CATEGORIES,
  UNCATEGORISED_CATEGORY,
} from "@/lib/categories/constants";
import { formatINR } from "@/lib/utils";
import type { ProductRow, StockStatus } from "@/lib/supabase/types";

const EMPTY_FORM = {
  name: "",
  company: "",
  category: "",
  pack: "",
  hsn: "",
  mrp: "",
  rate: "",
  gst_percent: "5",
  stock_status: "in_stock" as StockStatus,
  active: true,
};

export default function AdminProductsPage() {
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 30;
  const [loading, setLoading] = useState(true);

  const [tab, setTab] = useState<"all" | "review">("all");
  const [q, setQ] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const [activeFilter, setActiveFilter] = useState("");
  const [imageFilter, setImageFilter] = useState("");
  const [imageStats, setImageStats] = useState<{
    withImageCount: number;
    totalProducts: number;
  }>({ withImageCount: 0, totalProducts: 0 });
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkCategory, setBulkCategory] = useState<string>(ORDERED_CATEGORIES[0]);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<ProductRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadProducts = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
      });
      if (q.trim()) sp.set("q", q.trim());
      if (categoryFilter) sp.set("category", categoryFilter);
      if (stockFilter) sp.set("stock", stockFilter);
      if (activeFilter) sp.set("active", activeFilter);
      if (imageFilter) sp.set("image", imageFilter);
      if (tab === "review") sp.set("review", "true");

      const res = await fetch(`/api/admin/products?${sp.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setProducts(data.products || []);
        setTotalCount(data.totalCount || 0);
        if (data.imageStats) {
          setImageStats({
            withImageCount: Number(data.imageStats.withImageCount || 0),
            totalProducts: Number(data.imageStats.totalProducts || 0),
          });
        }
      }
    } finally {
      setLoading(false);
    }
  }, [page, q, categoryFilter, stockFilter, activeFilter, imageFilter, tab]);

  useEffect(() => {
    const t = setTimeout(loadProducts, 200);
    return () => clearTimeout(t);
  }, [loadProducts]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setDialogOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        company: form.company || null,
        category: form.category || null,
        pack: form.pack || null,
        hsn: form.hsn || null,
        mrp: form.mrp ? Number(form.mrp) : null,
        rate: Number(form.rate || 0),
        gst_percent: Number(form.gst_percent || 0),
        stock_status: form.stock_status,
        active: form.active,
      };
      const res = await fetch(
        editing ? `/api/admin/products/${editing.id}` : "/api/admin/products",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Save failed");
        return;
      }
      toast.success(editing ? "Product updated" : "Product added");
      setDialogOpen(false);
      await loadProducts();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (p: ProductRow) => {
    if (!confirm(`Delete "${p.name}"?`)) return;
    const res = await fetch(`/api/admin/products/${p.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete product");
      return;
    }
    toast.success("Product deleted");
    await loadProducts();
  };

  const handleStockToggle = async (p: ProductRow, nextStock: StockStatus) => {
    const res = await fetch(`/api/admin/products/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stock_status: nextStock }),
    });
    if (!res.ok) {
      toast.error("Failed to update stock status");
      return;
    }
    setProducts((prev) =>
      prev.map((row) => (row.id === p.id ? { ...row, stock_status: nextStock } : row))
    );
    toast.success(`${p.name} marked ${nextStock.replace("_", " ")}`);
  };

  const handleBulkActive = async (active: boolean) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;
    const res = await fetch("/api/admin/products/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, active }),
    });
    if (!res.ok) {
      toast.error("Bulk update failed");
      return;
    }
    toast.success(`${active ? "Activated" : "Deactivated"} ${ids.length} products`);
    setSelectedIds(new Set());
    await loadProducts();
  };

  const handleBulkSetCategory = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0 || !bulkCategory) return;
    const res = await fetch("/api/admin/products/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, category: bulkCategory }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      toast.error(data.error || "Bulk category update failed");
      return;
    }
    toast.success(`Set category "${bulkCategory}" (manual) on ${ids.length} product(s)`);
    setSelectedIds(new Set());
    await loadProducts();
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Products ({totalCount})</h1>
          <p className="text-sm text-slate-500">
            Manage catalogue items, 18 categories, stock availability, and manual overrides.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild type="button" variant="outline" className="bg-white">
            <Link href="/admin/products/import-images">
              <ImagePlus className="h-4 w-4 mr-1.5 text-teal-600" />
              Import Images
            </Link>
          </Button>
          <Button asChild type="button" variant="outline" className="bg-white">
            <Link href="/admin/categories">
              <Tags className="h-4 w-4 mr-1.5 text-teal-600" />
              Category Rules
            </Link>
          </Button>
          <Button type="button" onClick={openAdd} className="bg-teal-600 hover:bg-teal-700">
            <Plus className="h-4 w-4 mr-1.5" />
            Add Product
          </Button>
        </div>
      </div>

      {/* Image Coverage Counter */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
        <span className="font-semibold text-slate-700">
          <strong className="text-teal-700">{imageStats.withImageCount}</strong> of{" "}
          <strong>{imageStats.totalProducts}</strong> products have images
        </span>
        <Link
          href="/admin/products/import-images"
          className="font-bold text-teal-700 hover:underline"
        >
          Bulk upload images →
        </Link>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setTab("all");
            setPage(1);
            setSelectedIds(new Set());
          }}
          className={`rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === "all"
              ? "bg-teal-600 text-white shadow-xs"
              : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-50"
          }`}
        >
          All Products
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("review");
            setPage(1);
            setSelectedIds(new Set());
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
            tab === "review"
              ? "bg-amber-600 text-white shadow-xs"
              : "bg-white border border-amber-200 text-amber-800 hover:bg-amber-50"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Uncategorised / Low Confidence
        </button>
      </div>

      {/* Filters + Bulk Actions */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search product name, company, or category..."
              className="pl-9 text-xs"
            />
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => {
              setCategoryFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by category"
            className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
          >
            <option value="">All Categories</option>
            {ORDERED_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
            <option value={UNCATEGORISED_CATEGORY}>{UNCATEGORISED_CATEGORY} (Hidden)</option>
          </select>
          <select
            value={stockFilter}
            onChange={(e) => {
              setStockFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
          >
            <option value="">All Stock</option>
            <option value="in_stock">In Stock</option>
            <option value="limited">Limited</option>
            <option value="out_of_stock">Out of Stock</option>
          </select>
          <select
            value={activeFilter}
            onChange={(e) => {
              setActiveFilter(e.target.value);
              setPage(1);
            }}
            className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
          >
            <option value="">Active &amp; Inactive</option>
            <option value="true">Active Only</option>
            <option value="false">Inactive Only</option>
          </select>
          <select
            value={imageFilter}
            onChange={(e) => {
              setImageFilter(e.target.value);
              setPage(1);
            }}
            aria-label="Filter by product image"
            className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
          >
            <option value="">All Images</option>
            <option value="without_image">Without image</option>
            <option value="with_image">With image</option>
          </select>
        </div>

        {selectedIds.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 rounded-xl bg-teal-50 px-3 py-2.5 text-xs">
            <CheckSquare className="h-4 w-4 text-teal-700" />
            <span className="font-bold text-teal-900">{selectedIds.size} selected</span>

            <div className="flex flex-wrap items-center gap-1.5 ml-1">
              <select
                value={bulkCategory}
                onChange={(e) => setBulkCategory(e.target.value)}
                aria-label="Bulk category target"
                className="h-8 rounded-md border border-teal-200 bg-white px-2 text-xs font-medium"
              >
                {ALL_CATEGORY_NAMES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <Button
                type="button"
                size="sm"
                className="h-8 text-xs bg-teal-600 hover:bg-teal-700"
                onClick={handleBulkSetCategory}
              >
                Set category
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 ml-auto">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs bg-white"
                onClick={() => handleBulkActive(true)}
              >
                Bulk Activate
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 text-xs bg-white text-red-600"
                onClick={() => handleBulkActive(false)}
              >
                Bulk Deactivate
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Products Table */}
      <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        {loading ? (
          <div className="p-4 space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : products.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            No products match the current filters.
          </div>
        ) : (
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left text-slate-600 border-b">
              <tr>
                <th className="p-3 w-8">
                  <input
                    type="checkbox"
                    checked={products.length > 0 && products.every((p) => selectedIds.has(p.id))}
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds(new Set(products.map((p) => p.id)));
                      } else {
                        setSelectedIds(new Set());
                      }
                    }}
                  />
                </th>
                <th className="p-3 w-14">Image</th>
                <th className="p-3">Product</th>
                <th className="p-3">Category</th>
                <th className="p-3">Company / Pack</th>
                <th className="p-3">MRP / Rate</th>
                <th className="p-3">Stock</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {products.map((p) => {
                const conf =
                  p.category_confidence !== undefined && p.category_confidence !== null
                    ? Number(p.category_confidence)
                    : null;
                const isLowConf =
                  p.category === UNCATEGORISED_CATEGORY ||
                  !p.category ||
                  (conf !== null && conf < LOW_CONFIDENCE_THRESHOLD);

                return (
                  <tr key={p.id} className="hover:bg-slate-50/70">
                    <td className="p-3">
                      <input
                        type="checkbox"
                        checked={selectedIds.has(p.id)}
                        onChange={() => toggleSelect(p.id)}
                      />
                    </td>
                    <td className="p-3">
                      <Link
                        href={`/admin/products/${p.id}`}
                        className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50"
                        title="Edit product & image"
                      >
                        {p.image_thumb_url || p.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={p.image_thumb_url || p.image_url || ""}
                            alt={p.name}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ImageOff className="h-4 w-4 text-slate-300" />
                        )}
                      </Link>
                    </td>
                    <td className="p-3">
                      <Link
                        href={`/admin/products/${p.id}`}
                        className="font-bold text-slate-900 hover:text-teal-700 hover:underline"
                      >
                        {p.name}
                      </Link>
                      <p className="text-[11px] text-slate-500">
                        {p.hsn ? `HSN ${p.hsn}` : ""}
                        {p.legacy_category && p.legacy_category !== "A"
                          ? `${p.hsn ? " · " : ""}Legacy: ${p.legacy_category}`
                          : ""}
                      </p>
                      {p.category_review_reason && (
                        <p className="text-[11px] font-medium text-amber-700 mt-0.5">
                          {p.category_review_reason}
                        </p>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="flex flex-col gap-1 items-start">
                        <Badge
                          variant="outline"
                          className={
                            p.category === UNCATEGORISED_CATEGORY || !p.category
                              ? "border-red-200 bg-red-50 text-red-700"
                              : isLowConf
                                ? "border-amber-200 bg-amber-50 text-amber-800"
                                : "border-teal-200 bg-teal-50 text-teal-800"
                          }
                        >
                          {p.category || UNCATEGORISED_CATEGORY}
                        </Badge>
                        <span className="text-[10px] text-slate-500">
                          {p.category_source === "manual"
                            ? "manual"
                            : conf !== null
                              ? `rule · ${Math.round(conf * 100)}%`
                              : "legacy"}
                        </span>
                      </div>
                    </td>
                    <td className="p-3 text-slate-700">
                      <p className="font-medium">{p.company || "—"}</p>
                      <p className="text-[11px] text-slate-500">{p.pack || "—"}</p>
                    </td>
                    <td className="p-3">
                      <p className="font-extrabold text-teal-800">{formatINR(Number(p.rate))}</p>
                      <p className="text-[11px] text-slate-400">
                        {p.mrp ? `MRP ${formatINR(Number(p.mrp))}` : "No MRP"} · {p.gst_percent}% GST
                      </p>
                    </td>
                    <td className="p-3">
                      <select
                        value={p.stock_status}
                        onChange={(e) => handleStockToggle(p, e.target.value as StockStatus)}
                        className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold"
                      >
                        <option value="in_stock">In Stock</option>
                        <option value="limited">Limited</option>
                        <option value="out_of_stock">Out of Stock</option>
                      </select>
                    </td>
                    <td className="p-3">
                      <Badge
                        variant="outline"
                        className={
                          p.active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-slate-100 text-slate-500"
                        }
                      >
                        {p.active ? "Active" : "Inactive"}
                      </Badge>
                    </td>
                    <td className="p-3 text-right whitespace-nowrap space-x-1">
                      <Button asChild type="button" size="sm" variant="ghost" title="Edit product & image">
                        <Link href={`/admin/products/${p.id}`}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="text-red-600"
                        onClick={() => handleDelete(p)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {totalPages > 1 && (
        <div className="flex items-center justify-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            <ChevronLeft className="h-4 w-4 mr-1" />
            Prev
          </Button>
          <span className="text-xs font-semibold text-slate-600">
            Page {page} of {totalPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
            <ChevronRight className="h-4 w-4 ml-1" />
          </Button>
        </div>
      )}

      {/* Add/Edit Product Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Product" : "Add Product"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1">
                <Label>Product Name *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Company</Label>
                <Input
                  value={form.company}
                  onChange={(e) => setForm({ ...form, company: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Pack / Size</Label>
                <Input
                  value={form.pack}
                  onChange={(e) => setForm({ ...form, pack: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Category</Label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="">Auto-classify on save</option>
                  {ALL_CATEGORY_NAMES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>HSN</Label>
                <Input
                  value={form.hsn}
                  onChange={(e) => setForm({ ...form, hsn: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>MRP (₹)</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={form.mrp}
                  onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Selling Rate (₹) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  value={form.rate}
                  onChange={(e) => setForm({ ...form, rate: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>GST %</Label>
                <Input
                  type="number"
                  step="0.5"
                  value={form.gst_percent}
                  onChange={(e) => setForm({ ...form, gst_percent: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Stock Status</Label>
                <select
                  value={form.stock_status}
                  onChange={(e) =>
                    setForm({ ...form, stock_status: e.target.value as StockStatus })
                  }
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="in_stock">In Stock</option>
                  <option value="limited">Limited</option>
                  <option value="out_of_stock">Out of Stock</option>
                </select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold pt-1">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Active in Buyer Catalogue
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="bg-teal-600 hover:bg-teal-700">
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Save Product
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
