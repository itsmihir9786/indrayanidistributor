"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileArchive,
  ImagePlus,
  Loader2,
  Search,
  ShieldAlert,
  UploadCloud,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface CandidateOption {
  productId: string;
  name: string;
  company: string | null;
  pack: string | null;
  score: number;
  hasExistingImage: boolean;
  isExistingManual: boolean;
}

interface PreviewRow {
  fileKey: string;
  filename: string;
  sizeBytes: number;
  previewDataUrl: string | null;
  cleanQuery: string;
  autoMatchedProductId: string | null;
  confidence: number;
  topCandidates: CandidateOption[];
  blockedByManual: boolean;
}

interface RejectedRow {
  filename: string;
  reason: string;
}

interface CommitSummary {
  uploadedCount: number;
  skippedManualCount: number;
  skippedUnassignedCount: number;
  failedCount: number;
  errors: { filename: string; message: string }[];
}

function SearchableProductPicker({
  row,
  selectedProductId,
  selectedLabel,
  onSelect,
}: {
  row: PreviewRow;
  selectedProductId: string | null;
  selectedLabel: string;
  onSelect: (productId: string | null, label: string, isManual: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [remoteOptions, setRemoteOptions] = useState<CandidateOption[]>([]);
  const [searching, setSearching] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  useEffect(() => {
    if (!open) return;
    const q = searchText.trim();
    if (q.length < 2) {
      setRemoteOptions([]);
      return;
    }
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await fetch(
          `/api/admin/products?q=${encodeURIComponent(q)}&pageSize=12`
        );
        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data.products) ? data.products : [];
          setRemoteOptions(
            list.map((p: Record<string, unknown>) => ({
              productId: String(p.id),
              name: String(p.name),
              company: p.company ? String(p.company) : null,
              pack: p.pack ? String(p.pack) : null,
              score: 0,
              hasExistingImage: Boolean(p.image_url),
              isExistingManual: Boolean(p.image_url && p.image_source === "manual"),
            }))
          );
        }
      } finally {
        setSearching(false);
      }
    }, 200);
    return () => clearTimeout(timer);
  }, [open, searchText]);

  const options = searchText.trim().length >= 2 ? remoteOptions : row.topCandidates;

  return (
    <div ref={wrapRef} className="relative">
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex min-h-[38px] flex-1 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-left text-xs font-medium text-slate-800 hover:border-teal-400"
        >
          <span className="truncate">
            {selectedProductId ? selectedLabel : "Skip / Pick product..."}
          </span>
          <Search className="h-3.5 w-3.5 shrink-0 text-slate-400" />
        </button>
        {selectedProductId && (
          <button
            type="button"
            title="Skip this image"
            onClick={() => onSelect(null, "", false)}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:text-red-600"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (
        <div className="absolute left-0 right-0 top-[calc(100%+4px)] z-40 rounded-xl border border-slate-200 bg-white p-2 shadow-xl space-y-2 min-w-[260px]">
          <Input
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Search any product name..."
            className="h-8 text-xs"
            autoFocus
          />

          <div className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            <button
              type="button"
              onClick={() => {
                onSelect(null, "", false);
                setOpen(false);
              }}
              className="w-full px-2 py-1.5 text-left text-xs font-semibold text-slate-500 hover:bg-slate-50"
            >
              Skip this image (do not attach)
            </button>

            {searching && (
              <div className="flex items-center gap-1.5 px-2 py-2 text-xs text-slate-500">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Searching...
              </div>
            )}

            {options.map((opt) => (
              <button
                key={opt.productId}
                type="button"
                onClick={() => {
                  onSelect(opt.productId, opt.name, opt.isExistingManual);
                  setOpen(false);
                }}
                className="flex w-full items-start justify-between gap-2 px-2 py-2 text-left text-xs hover:bg-teal-50 rounded-md"
              >
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 truncate">{opt.name}</p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {[opt.company, opt.pack].filter(Boolean).join(" · ") || "Generic"}
                  </p>
                </div>
                <div className="flex flex-col items-end gap-0.5 shrink-0">
                  {opt.score > 0 && (
                    <span className="text-[10px] font-bold text-teal-700">
                      {Math.round(opt.score * 100)}%
                    </span>
                  )}
                  {opt.isExistingManual && (
                    <span className="text-[10px] font-semibold text-amber-700">Manual</span>
                  )}
                </div>
              </button>
            ))}

            {!searching && options.length === 0 && (
              <p className="px-2 py-2 text-xs text-slate-400">
                Type 2+ characters to search all products.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function AdminBulkImportImagesPage() {
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [replaceExisting, setReplaceExisting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [committing, setCommitting] = useState(false);

  const [previewItems, setPreviewItems] = useState<PreviewRow[]>([]);
  const [rejectedFiles, setRejectedFiles] = useState<RejectedRow[]>([]);
  const [assignments, setAssignments] = useState<
    Record<string, { productId: string | null; label: string; isManual: boolean }>
  >({});
  const [commitSummary, setCommitSummary] = useState<CommitSummary | null>(null);

  const imageFilesRef = useRef<HTMLInputElement>(null);
  const zipFileRef = useRef<HTMLInputElement>(null);

  const analyzeFiles = async (files: File[]) => {
    if (files.length === 0) return;
    setSelectedFiles(files);
    setAnalyzing(true);
    setCommitSummary(null);
    setPreviewItems([]);
    setRejectedFiles([]);

    try {
      const fd = new FormData();
      for (const f of files) {
        fd.append("files", f);
      }

      const res = await fetch("/api/admin/products/images/preview", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Failed to analyze images");
        return;
      }

      const items: PreviewRow[] = data.items || [];
      setPreviewItems(items);
      setRejectedFiles(data.rejectedFiles || []);

      const initialAssign: Record<
        string,
        { productId: string | null; label: string; isManual: boolean }
      > = {};
      for (const item of items) {
        if (item.autoMatchedProductId) {
          const matchCand = item.topCandidates.find(
            (c) => c.productId === item.autoMatchedProductId
          );
          initialAssign[item.fileKey] = {
            productId: item.autoMatchedProductId,
            label: matchCand?.name || "Matched product",
            isManual: Boolean(matchCand?.isExistingManual),
          };
        } else {
          initialAssign[item.fileKey] = {
            productId: null,
            label: "",
            isManual: false,
          };
        }
      }
      setAssignments(initialAssign);
      toast.success(`Analyzed ${items.length} valid image(s)`);
    } catch {
      toast.error("Network error while analyzing files.");
    } finally {
      setAnalyzing(false);
    }
  };

  const stats = useMemo(() => {
    let assigned = 0;
    let protectedManual = 0;
    let skipped = 0;
    for (const item of previewItems) {
      const a = assignments[item.fileKey];
      if (!a?.productId) {
        skipped++;
      } else if (a.isManual && !replaceExisting) {
        protectedManual++;
      } else {
        assigned++;
      }
    }
    return { assigned, protectedManual, skipped };
  }, [previewItems, assignments, replaceExisting]);

  const handleConfirmImport = async () => {
    if (selectedFiles.length === 0 || previewItems.length === 0) return;
    setCommitting(true);
    try {
      const fd = new FormData();
      for (const f of selectedFiles) {
        fd.append("files", f);
      }
      fd.append(
        "manifest",
        JSON.stringify({
          replaceExisting,
          assignments: previewItems.map((item) => ({
            fileKey: item.fileKey,
            productId: assignments[item.fileKey]?.productId || null,
          })),
        })
      );

      const res = await fetch("/api/admin/products/images/commit", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Bulk image import failed");
        return;
      }

      setCommitSummary(data.summary);
      toast.success(
        `Uploaded ${data.summary?.uploadedCount || 0} product image(s)`
      );
    } catch {
      toast.error("Network error while importing images.");
    } finally {
      setCommitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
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
            <span className="font-semibold text-slate-800">Import Images</span>
          </nav>
          <h1 className="text-2xl font-extrabold text-slate-900">Import Product Images</h1>
          <p className="text-sm text-slate-500">
            Upload many photos or a ZIP archive. Filenames are matched automatically to products for
            review before saving.
          </p>
        </div>

        <Button asChild variant="outline" size="sm" className="bg-white self-start sm:self-auto min-h-[44px]">
          <Link href="/admin/products">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Back to Products
          </Link>
        </Button>
      </div>

      {/* Upload Dropzone Card */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base font-extrabold">1. Select Images or ZIP Archive</CardTitle>
          <CardDescription className="text-xs">
            Accepts JPG, PNG, WebP, HEIC (up to 8 MB each, max 100 images per batch) or a .zip
            archive. Name files close to product names (e.g. &ldquo;Dolo 650.jpg&rdquo;) for
            automatic matching.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <input
            ref={imageFilesRef}
            type="file"
            multiple
            accept=".jpg,.jpeg,.png,.webp,.heic,.heif,image/jpeg,image/png,image/webp,image/heic,image/heif"
            className="hidden"
            onChange={(e) => analyzeFiles(Array.from(e.target.files || []))}
          />
          <input
            ref={zipFileRef}
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => analyzeFiles(Array.from(e.target.files || []))}
          />

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              analyzeFiles(Array.from(e.dataTransfer.files || []));
            }}
            className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition ${
              dragActive
                ? "border-teal-500 bg-teal-50/70"
                : "border-slate-200 bg-slate-50/60 hover:border-teal-300"
            }`}
          >
            {analyzing ? (
              <div className="flex flex-col items-center gap-2 text-xs font-semibold text-teal-700">
                <Loader2 className="h-7 w-7 animate-spin" />
                <span>Validating files and matching product names...</span>
              </div>
            ) : (
              <>
                <UploadCloud className="h-8 w-8 text-teal-600 mb-2" />
                <p className="text-sm font-bold text-slate-800">
                  Drag &amp; drop multiple product photos or a .zip here
                </p>
                <p className="text-xs text-slate-500 mt-1 mb-4">
                  Nothing is written to products until you review matches and press Confirm.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Button
                    type="button"
                    onClick={() => imageFilesRef.current?.click()}
                    className="min-h-[44px] bg-teal-600 hover:bg-teal-700 text-xs font-bold"
                  >
                    <ImagePlus className="h-4 w-4 mr-1.5" />
                    Select Multiple Images
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => zipFileRef.current?.click()}
                    className="min-h-[44px] bg-white text-xs font-bold"
                  >
                    <FileArchive className="h-4 w-4 mr-1.5 text-teal-700" />
                    Select ZIP Archive
                  </Button>
                </div>
              </>
            )}
          </div>

          <label className="inline-flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs font-semibold text-amber-900">
            <input
              type="checkbox"
              checked={replaceExisting}
              onChange={(e) => setReplaceExisting(e.target.checked)}
            />
            Replace existing manual images (unchecked by default so manual photos stay safe)
          </label>
        </CardContent>
      </Card>

      {/* Rejected Files Notice */}
      {rejectedFiles.length > 0 && (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-4 space-y-1.5 text-xs text-red-800">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {rejectedFiles.length} file(s) rejected during validation:
          </p>
          <ul className="list-disc pl-5 space-y-0.5">
            {rejectedFiles.slice(0, 15).map((r, i) => (
              <li key={`${r.filename}-${i}`}>
                <strong>{r.filename}:</strong> {r.reason}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Commit Result Summary */}
      {commitSummary && (
        <Card className="border-emerald-200 bg-emerald-50/60">
          <CardContent className="p-4 space-y-2 text-xs">
            <p className="text-sm font-extrabold text-emerald-900 flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Import Complete
            </p>
            <div className="flex flex-wrap gap-3 font-semibold text-emerald-900">
              <span>Uploaded: {commitSummary.uploadedCount}</span>
              <span>Protected manual skipped: {commitSummary.skippedManualCount}</span>
              <span>Skipped / unassigned: {commitSummary.skippedUnassignedCount}</span>
              <span>Failed: {commitSummary.failedCount}</span>
            </div>
            {commitSummary.errors.length > 0 && (
              <ul className="list-disc pl-5 text-red-700 pt-1">
                {commitSummary.errors.map((err, i) => (
                  <li key={`${err.filename}-${i}`}>
                    {err.filename}: {err.message}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      )}

      {/* Match Preview Table */}
      {previewItems.length > 0 && (
        <Card>
          <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-base font-extrabold">
                2. Review Matches ({previewItems.length} files)
              </CardTitle>
              <CardDescription className="text-xs">
                Ready to upload: <strong>{stats.assigned}</strong> · Skipped:{" "}
                <strong>{stats.skipped}</strong> · Protected manual:{" "}
                <strong>{stats.protectedManual}</strong>
              </CardDescription>
            </div>
            <Button
              type="button"
              disabled={committing || stats.assigned === 0}
              onClick={handleConfirmImport}
              className="min-h-[44px] bg-teal-600 hover:bg-teal-700 text-xs font-bold"
            >
              {committing ? (
                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
              ) : (
                <CheckCircle2 className="h-4 w-4 mr-1.5" />
              )}
              Confirm &amp; Upload ({stats.assigned})
            </Button>
          </CardHeader>
          <CardContent className="p-0 sm:p-4 sm:pt-0">
            <div className="divide-y divide-slate-100 rounded-xl border border-slate-200 overflow-visible">
              {previewItems.map((row) => {
                const current = assignments[row.fileKey] || {
                  productId: null,
                  label: "",
                  isManual: false,
                };
                const pct = Math.round(row.confidence * 100);
                const isProtected = Boolean(
                  current.productId && current.isManual && !replaceExisting
                );

                return (
                  <div
                    key={row.fileKey}
                    className="grid gap-3 p-3 sm:grid-cols-12 sm:items-center bg-white"
                  >
                    {/* Thumbnail + filename */}
                    <div className="flex items-center gap-3 sm:col-span-5 min-w-0">
                      <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                        {row.previewDataUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={row.previewDataUrl}
                            alt={row.filename}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <ImagePlus className="h-4 w-4 text-slate-300" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-bold text-slate-900">
                          {row.filename}
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[11px] text-slate-500">
                            {(row.sizeBytes / 1024).toFixed(0)} KB
                          </span>
                          <Badge
                            variant="outline"
                            className={
                              row.autoMatchedProductId
                                ? "border-emerald-200 bg-emerald-50 text-emerald-800 text-[10px]"
                                : pct >= 50
                                  ? "border-amber-200 bg-amber-50 text-amber-800 text-[10px]"
                                  : "border-slate-200 bg-slate-50 text-slate-600 text-[10px]"
                            }
                          >
                            {row.confidence > 0 ? `${pct}% match` : "No match"}
                          </Badge>
                        </div>
                      </div>
                    </div>

                    {/* Product Picker */}
                    <div className="sm:col-span-5">
                      <SearchableProductPicker
                        row={row}
                        selectedProductId={current.productId}
                        selectedLabel={current.label}
                        onSelect={(productId, label, isManual) =>
                          setAssignments((prev) => ({
                            ...prev,
                            [row.fileKey]: { productId, label, isManual },
                          }))
                        }
                      />
                      {isProtected && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-amber-700">
                          <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                          Manual image protected — will be skipped unless Replace existing is ticked.
                        </p>
                      )}
                    </div>

                    {/* Status indicator */}
                    <div className="sm:col-span-2 flex sm:justify-end">
                      {current.productId ? (
                        isProtected ? (
                          <Badge variant="outline" className="border-amber-200 bg-amber-50 text-amber-800 text-[10px]">
                            Protected
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="border-teal-200 bg-teal-50 text-teal-800 text-[10px]">
                            Will upload
                          </Badge>
                        )
                      ) : (
                        <Badge variant="outline" className="border-slate-200 text-slate-500 text-[10px]">
                          Skipped
                        </Badge>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
