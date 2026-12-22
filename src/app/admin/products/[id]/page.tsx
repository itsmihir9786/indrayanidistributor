"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Save,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { ALL_CATEGORY_NAMES } from "@/lib/categories/constants";
import type { ProductRow, StockStatus } from "@/lib/supabase/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";

const MAX_BYTES = 8 * 1024 * 1024;
const ALLOWED_EXT_RE = /\.(jpg|jpeg|png|webp|heic|heif)$/i;
const ACCEPT_ATTR =
  ".jpg,.jpeg,.png,.webp,.heic,.heif,image/jpeg,image/png,image/webp,image/heic,image/heif";

function validateClientFile(file: File): string | null {
  if (file.size === 0) return "Selected image file is empty.";
  if (file.size > MAX_BYTES) {
    return `"${file.name}" exceeds 8 MB (${(file.size / 1024 / 1024).toFixed(1)} MB). Max allowed is 8 MB.`;
  }
  const hasValidExt = ALLOWED_EXT_RE.test(file.name);
  const validMime =
    !file.type ||
    file.type === "application/octet-stream" ||
    /^image\/(jpeg|jpg|png|webp|heic|heif)$/i.test(file.type);
  if (!hasValidExt || !validMime) {
    return `"${file.name}" is not a supported image. Please use JPG, PNG, WebP, or HEIC up to 8 MB.`;
  }
  return null;
}

export default function AdminProductEditPage() {
  const params = useParams<{ id: string }>();
  const productId = String(params?.id || "");

  const [product, setProduct] = useState<ProductRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [form, setForm] = useState({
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
  });
  const [savingDetails, setSavingDetails] = useState(false);

  const [dragActive, setDragActive] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);
  const [removingImage, setRemovingImage] = useState(false);

  const galleryInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const loadProduct = useCallback(async () => {
    if (!productId) return;
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch(`/api/admin/products/${productId}`);
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.product) {
        setLoadError(data.error || "Unable to load product.");
        return;
      }
      const p: ProductRow = data.product;
      setProduct(p);
      setForm({
        name: p.name,
        company: p.company || "",
        category: p.category || "",
        pack: p.pack || "",
        hsn: p.hsn || "",
        mrp: p.mrp !== null && p.mrp !== undefined ? String(p.mrp) : "",
        rate: String(p.rate),
        gst_percent: String(p.gst_percent),
        stock_status: p.stock_status,
        active: p.active,
      });
    } catch {
      setLoadError("Unable to reach server.");
    } finally {
      setLoading(false);
    }
  }, [productId]);

  useEffect(() => {
    loadProduct();
  }, [loadProduct]);

  const handleSaveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!product) return;
    setSavingDetails(true);
    try {
      const res = await fetch(`/api/admin/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          company: form.company || null,
          category: form.category || null,
          pack: form.pack || null,
          hsn: form.hsn || null,
          mrp: form.mrp ? Number(form.mrp) : null,
          rate: Number(form.rate),
          gst_percent: Number(form.gst_percent),
          stock_status: form.stock_status,
          active: form.active,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to update product");
        return;
      }
      setProduct(data.product);
      toast.success("Product details saved");
    } finally {
      setSavingDetails(false);
    }
  };

  const handleImageFile = async (file: File | undefined | null) => {
    if (!file || !product) return;
    setImageError(null);

    const clientValidationError = validateClientFile(file);
    if (clientValidationError) {
      setImageError(clientValidationError);
      toast.error(clientValidationError);
      return;
    }

    setUploadingImage(true);
    try {
      const fd = new FormData();
      fd.append("file", file);

      const res = await fetch(`/api/admin/products/${product.id}/image`, {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data.error || "Image upload failed.";
        setImageError(msg);
        toast.error(msg);
        return;
      }
      setProduct(data.product);
      toast.success("Product image processed and saved as WebP");
    } catch {
      const msg = "Network error while uploading image.";
      setImageError(msg);
      toast.error(msg);
    } finally {
      setUploadingImage(false);
      if (galleryInputRef.current) galleryInputRef.current.value = "";
      if (cameraInputRef.current) cameraInputRef.current.value = "";
    }
  };

  const handleRemoveImage = async () => {
    if (!product) return;
    setRemovingImage(true);
    setImageError(null);
    try {
      const res = await fetch(`/api/admin/products/${product.id}/image`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to remove image");
        return;
      }
      setProduct(data.product);
      setConfirmRemoveOpen(false);
      toast.success("Product image removed");
    } finally {
      setRemovingImage(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-5 lg:grid-cols-12">
          <Skeleton className="h-96 lg:col-span-5 rounded-2xl" />
          <Skeleton className="h-96 lg:col-span-7 rounded-2xl" />
        </div>
      </div>
    );
  }

  if (loadError || !product) {
    return (
      <div className="space-y-4">
        <Button asChild variant="outline" size="sm" className="bg-white">
          <Link href="/admin/products">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to Products
          </Link>
        </Button>
        <div className="rounded-2xl border border-red-200 bg-red-50 p-6 text-sm text-red-700">
          {loadError || "Product not found."}
        </div>
      </div>
    );
  }

  const hasImage = Boolean(product.image_url);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <nav className="flex items-center gap-1.5 text-xs text-slate-500 mb-1">
            <Link href="/admin" className="hover:text-teal-700">
              Admin
            </Link>
            <span>/</span>
            <Link href="/admin/products" className="hover:text-teal-700">
              Products
            </Link>
            <span>/</span>
            <span className="font-semibold text-slate-800 truncate max-w-[200px]">
              {product.name}
            </span>
          </nav>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">{product.name}</h1>
        </div>
        <Button asChild variant="outline" size="sm" className="bg-white self-start sm:self-auto min-h-[44px]">
          <Link href="/admin/products">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to Products
          </Link>
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Image Card */}
        <Card className="lg:col-span-5">
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="text-base font-extrabold">Image</CardTitle>
              {product.image_source && (
                <Badge variant="outline" className="border-teal-200 bg-teal-50 text-teal-800 text-[11px]">
                  Source: {product.image_source}
                </Badge>
              )}
            </div>
            <CardDescription className="text-xs">
              JPG, PNG, WebP, or HEIC up to 8 MB. Auto-rotated, EXIF stripped, converted to WebP
              (900px + 200px thumbnail).
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Hidden file inputs */}
            <input
              ref={galleryInputRef}
              type="file"
              accept={ACCEPT_ATTR}
              className="hidden"
              onChange={(e) => handleImageFile(e.target.files?.[0])}
            />
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => handleImageFile(e.target.files?.[0])}
            />

            {/* Preview + Drag & Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragActive(true);
              }}
              onDragLeave={() => setDragActive(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragActive(false);
                handleImageFile(e.dataTransfer.files?.[0]);
              }}
              className={`relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed p-4 text-center transition ${
                dragActive
                  ? "border-teal-500 bg-teal-50/70"
                  : "border-slate-200 bg-slate-50/60 hover:border-teal-300"
              }`}
            >
              {uploadingImage ? (
                <div className="flex h-56 w-full flex-col items-center justify-center gap-2 text-xs font-semibold text-teal-700">
                  <Loader2 className="h-7 w-7 animate-spin" />
                  <span>Processing WebP &amp; thumbnail...</span>
                </div>
              ) : hasImage ? (
                <div className="w-full space-y-2">
                  <div className="mx-auto flex h-56 w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={product.image_url || ""}
                      alt={product.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Drag &amp; drop a new image here to replace
                  </p>
                </div>
              ) : (
                <div className="flex h-56 w-full flex-col items-center justify-center gap-2 px-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white border border-slate-200 text-slate-400">
                    <ImageIcon className="h-6 w-6" />
                  </div>
                  <p className="text-xs font-bold text-slate-700">
                    Drag &amp; drop a product image here
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Supports JPG, PNG, WebP, HEIC (max 8 MB)
                  </p>
                </div>
              )}
            </div>

            {imageError && (
              <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-xs text-red-700">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{imageError}</span>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                disabled={uploadingImage}
                onClick={() => galleryInputRef.current?.click()}
                className="min-h-[44px] w-full bg-teal-600 hover:bg-teal-700 text-xs font-bold"
              >
                {hasImage ? (
                  <>
                    <RefreshCw className="h-4 w-4 mr-1.5" />
                    Replace Image
                  </>
                ) : (
                  <>
                    <UploadCloud className="h-4 w-4 mr-1.5" />
                    Choose from Gallery
                  </>
                )}
              </Button>

              <Button
                type="button"
                variant="outline"
                disabled={uploadingImage}
                onClick={() => cameraInputRef.current?.click()}
                className="min-h-[44px] w-full bg-white text-xs font-bold border-teal-200 text-teal-800 hover:bg-teal-50"
              >
                <Camera className="h-4 w-4 mr-1.5" />
                Take photo / Choose from gallery
              </Button>
            </div>

            {hasImage && (
              <Button
                type="button"
                variant="outline"
                disabled={uploadingImage || removingImage}
                onClick={() => setConfirmRemoveOpen(true)}
                className="w-full min-h-[44px] border-red-200 text-red-700 hover:bg-red-50 text-xs font-bold"
              >
                <Trash2 className="h-4 w-4 mr-1.5" />
                Remove Image
              </Button>
            )}
          </CardContent>
        </Card>

        {/* Product Details Card */}
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle className="text-base font-extrabold">Product Details</CardTitle>
            <CardDescription className="text-xs">
              Editing category sets manual lock so automated rules never overwrite your choice.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveDetails} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="sm:col-span-2 space-y-1">
                  <Label htmlFor="prod-name">Product Name *</Label>
                  <Input
                    id="prod-name"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-company">Company</Label>
                  <Input
                    id="prod-company"
                    value={form.company}
                    onChange={(e) => setForm({ ...form, company: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-pack">Pack / Size</Label>
                  <Input
                    id="prod-pack"
                    value={form.pack}
                    onChange={(e) => setForm({ ...form, pack: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-category">Category</Label>
                  <select
                    id="prod-category"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="">Select category...</option>
                    {ALL_CATEGORY_NAMES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                    {form.category &&
                      !ALL_CATEGORY_NAMES.includes(
                        form.category as (typeof ALL_CATEGORY_NAMES)[number]
                      ) && <option value={form.category}>{form.category} (Legacy)</option>}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-hsn">HSN Code</Label>
                  <Input
                    id="prod-hsn"
                    value={form.hsn}
                    onChange={(e) => setForm({ ...form, hsn: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-mrp">MRP</Label>
                  <Input
                    id="prod-mrp"
                    type="number"
                    step="0.01"
                    value={form.mrp}
                    onChange={(e) => setForm({ ...form, mrp: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-rate">Selling Rate *</Label>
                  <Input
                    id="prod-rate"
                    type="number"
                    step="0.01"
                    value={form.rate}
                    onChange={(e) => setForm({ ...form, rate: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-gst">GST %</Label>
                  <Input
                    id="prod-gst"
                    type="number"
                    step="0.1"
                    value={form.gst_percent}
                    onChange={(e) => setForm({ ...form, gst_percent: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="prod-stock">Stock Status</Label>
                  <select
                    id="prod-stock"
                    value={form.stock_status}
                    onChange={(e) =>
                      setForm({ ...form, stock_status: e.target.value as StockStatus })
                    }
                    className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                  >
                    <option value="in_stock">In Stock</option>
                    <option value="limited">Limited Stock</option>
                    <option value="out_of_stock">Out of Stock</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm font-medium pt-1">
                <input
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                />
                Product is Active in Buyer Catalogue
              </label>

              <div className="flex justify-end pt-2">
                <Button
                  type="submit"
                  disabled={savingDetails}
                  className="min-h-[44px] bg-teal-600 hover:bg-teal-700 font-bold"
                >
                  {savingDetails ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <Save className="h-4 w-4 mr-1.5" />
                  )}
                  Save Changes
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Confirmation Dialog before Removing Image */}
      <Dialog open={confirmRemoveOpen} onOpenChange={setConfirmRemoveOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove Product Image?</DialogTitle>
            <DialogDescription>
              This deletes the stored WebP image and thumbnail for{" "}
              <strong>{product.name}</strong>. You can upload another image anytime.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              disabled={removingImage}
              onClick={() => setConfirmRemoveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={removingImage}
              onClick={handleRemoveImage}
              className="bg-red-600 hover:bg-red-700 text-white"
            >
              {removingImage && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
              Yes, Remove Image
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
