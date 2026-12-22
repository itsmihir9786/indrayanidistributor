"use client";

import { useState, useEffect, useCallback } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  History,
  Loader2,
  Lock,
  RefreshCw,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ImportLogRow } from "@/lib/supabase/types";

type EntityType = "buyers" | "products";

interface SheetMeta {
  name: string;
  rowCount: number;
  headerRowIndex: number;
  headers: string[];
  suggestedMapping: Record<string, string[]>;
}

interface PreviewResponse {
  entityType: EntityType;
  fileName: string;
  sheets: SheetMeta[];
  activeSheet: string;
  mapping: Record<string, string[]>;
  summary: {
    inputCount: number;
    validCount: number;
    droppedCount: number;
    mergedCount: number;
    flaggedCount: number;
    guessedCount: number;
  };
  previewRows: Record<string, unknown>[];
  reviewItems: {
    row_number: number;
    action: string;
    reason: string;
    record_name: string;
    details: string;
  }[];
  validationWarnings: { rowName: string; message: string }[];
}

interface CommitResult {
  summary: {
    entityType: EntityType;
    sourceFile: string;
    totalRows: number;
    insertedCount: number;
    updatedCount: number;
    skippedCount: number;
    errorCount: number;
    errors: { row: number; name: string; message: string }[];
  };
}

const BUYER_FIELDS = [
  { key: "name", label: "Buyer / Shop / Hospital Name", required: true },
  { key: "external_code", label: "Party Code (idempotent key)" },
  { key: "type", label: "Type (medical / hospital / clinic)" },
  { key: "grade", label: "Internal Grade (A–F)" },
  { key: "grade_notes", label: "Grade Notes" },
  { key: "contact_person", label: "Contact Person" },
  { key: "phone", label: "Phone / Mobile" },
  { key: "whatsapp", label: "WhatsApp Number" },
  { key: "email", label: "Email" },
  { key: "address", label: "Address" },
  { key: "area", label: "Area / Locality" },
  { key: "city", label: "City" },
  { key: "gstin", label: "GSTIN" },
  { key: "drug_licence_no", label: "Drug Licence No" },
];

const PRODUCT_FIELDS = [
  { key: "name", label: "Product / Item Name", required: true },
  { key: "external_code", label: "Product Code (idempotent key)" },
  { key: "company", label: "Company / Manufacturer" },
  { key: "pack", label: "Pack / Size" },
  { key: "category", label: "Category / Salt" },
  { key: "hsn", label: "HSN Code" },
  { key: "mrp", label: "MRP" },
  { key: "rate", label: "Selling Rate", required: true },
  { key: "gst_percent", label: "GST %" },
  { key: "stock", label: "Stock / Balance" },
];

export default function AdminImportPage() {
  const [entityType, setEntityType] = useState<EntityType>("buyers");
  const [file, setFile] = useState<File | null>(null);
  const [activeSheet, setActiveSheet] = useState<string>("");
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [commitResult, setCommitResult] = useState<CommitResult | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);

  const [logs, setLogs] = useState<ImportLogRow[]>([]);
  const [authNeeded, setAuthNeeded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const fetchLogs = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/import/logs");
      if (res.status === 401) {
        setAuthNeeded(true);
        return;
      }
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setLoadError(sanitizeClientErrorMessage(body.error, "Unable to load import history."));
        return;
      }
      const data = await res.json();
      setAuthNeeded(false);
      setLoadError(null);
      setLogs(data.logs || []);
    } catch {
      setLoadError("Unable to load import history right now.");
    }
  }, []);

  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  const runPreview = async (
    targetFile: File,
    type: EntityType,
    sheetOverride?: string,
    mappingOverride?: Record<string, string>
  ) => {
    setLoadingPreview(true);
    setCommitResult(null);
    try {
      const fd = new FormData();
      fd.append("file", targetFile);
      fd.append("entityType", type);
      if (sheetOverride) fd.append("sheetName", sheetOverride);
      if (mappingOverride) fd.append("mapping", JSON.stringify(mappingOverride));

      const res = await fetch("/api/admin/import/preview", { method: "POST", body: fd });
      const data = await res.json();
      if (res.status === 401) {
        setAuthNeeded(true);
        toast.error("Your session expired. Please sign in again.");
        return;
      }
      if (!res.ok) {
        toast.error(data.error || "Preview failed");
        return;
      }

      setPreview(data);
      setActiveSheet(data.activeSheet);
      const flatMapping: Record<string, string> = {};
      for (const [k, cols] of Object.entries(data.mapping as Record<string, string[]>)) {
        if (cols && cols.length > 0) flatMapping[k] = cols[0];
      }
      setMapping(flatMapping);
    } catch (err) {
      toast.error(sanitizeClientErrorMessage(err, "Failed to preview file"));
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selected = e.target.files?.[0] || null;
    setFile(selected);
    setPreview(null);
    setCommitResult(null);
    if (selected) {
      runPreview(selected, entityType);
    }
  };

  const handleCommit = async () => {
    if (!file || !preview) return;
    setCommitting(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("entityType", entityType);
      if (activeSheet) fd.append("sheetName", activeSheet);
      fd.append("mapping", JSON.stringify(mapping));

      const res = await fetch("/api/admin/import/commit", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Import failed");
        return;
      }
      setCommitResult(data);
      toast.success(
        `Imported ${data.summary.insertedCount} new & updated ${data.summary.updatedCount} ${entityType}`
      );
      await fetchLogs();
    } catch (err) {
      toast.error(sanitizeClientErrorMessage(err, "Import commit failed"));
    } finally {
      setCommitting(false);
    }
  };

  const fields = entityType === "buyers" ? BUYER_FIELDS : PRODUCT_FIELDS;
  const activeSheetMeta = preview?.sheets.find((s) => s.name === activeSheet);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Data Importer</h1>
          <p className="text-sm text-slate-500">
            Upload Excel (.xlsx / .xls) or CSV sheets to clean, preview, and update buyers or
            products.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={fetchLogs}>
          <RefreshCw className="h-4 w-4 mr-1.5" />
          Refresh History
        </Button>
      </div>

      {authNeeded && (
        <Card className="border-amber-200 bg-amber-50/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Lock className="h-4 w-4 text-amber-700" />
              Session Expired
            </CardTitle>
            <CardDescription>
              Please sign in again via Owner / Staff Login to run imports.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button type="button" onClick={() => window.location.reload()}>
              Return to Owner / Staff Login
            </Button>
          </CardContent>
        </Card>
      )}

      {loadError && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900">
          {loadError}
        </div>
      )}

      {/* Step 1: Entity Type & File Upload */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">1. Choose Type & Upload File</CardTitle>
          <CardDescription>
            Reuses the cleaning pipeline (whitespace, phone +91, A–F grades, fuzzy deduplication).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant={entityType === "buyers" ? "default" : "outline"}
              onClick={() => {
                setEntityType("buyers");
                if (file) runPreview(file, "buyers");
              }}
            >
              Buyers (Medical / Hospital / Clinic)
            </Button>
            <Button
              type="button"
              variant={entityType === "products" ? "default" : "outline"}
              onClick={() => {
                setEntityType("products");
                if (file) runPreview(file, "products");
              }}
            >
              Products (Catalogue & Rates)
            </Button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
            <Upload className="h-6 w-6 text-teal-600 shrink-0" />
            <div className="flex-1 space-y-1">
              <Label htmlFor="import-file" className="text-sm font-semibold">
                Select .xlsx, .xls, or .csv file (max 15 MB)
              </Label>
              <Input
                id="import-file"
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileChange}
                className="bg-white"
              />
            </div>
            {loadingPreview && (
              <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
                <Loader2 className="h-4 w-4 animate-spin" />
                Parsing & cleaning...
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Step 2: Sheet & Column Mapping */}
      {preview && activeSheetMeta && (
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">2. Column Mapping (Auto-Suggested)</CardTitle>
                <CardDescription>
                  Detected header row #{activeSheetMeta.headerRowIndex} with{" "}
                  {activeSheetMeta.headers.length} columns.
                </CardDescription>
              </div>
              {preview.sheets.length > 1 && (
                <div className="flex items-center gap-2">
                  <Label className="text-xs">Sheet:</Label>
                  <select
                    value={activeSheet}
                    onChange={(e) => {
                      const nextSheet = e.target.value;
                      setActiveSheet(nextSheet);
                      if (file) runPreview(file, entityType, nextSheet);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium"
                  >
                    {preview.sheets.map((s) => (
                      <option key={s.name} value={s.name}>
                        {s.name} ({s.rowCount} rows)
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {fields.map((f) => (
                <div key={f.key} className="space-y-1">
                  <Label className="text-xs font-semibold">
                    {f.label}{" "}
                    {f.required && <span className="text-red-600">*</span>}
                  </Label>
                  <select
                    value={mapping[f.key] || "__none__"}
                    onChange={(e) =>
                      setMapping((prev) => ({
                        ...prev,
                        [f.key]: e.target.value === "__none__" ? "" : e.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
                  >
                    <option value="__none__">— Ignore / Not Present —</option>
                    {activeSheetMeta.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={loadingPreview}
                onClick={() => file && runPreview(file, entityType, activeSheet, mapping)}
              >
                Re-run Preview with Mapping
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Step 3: Preview, Validation Warnings & Commit */}
      {preview && (
        <Card>
          <CardHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <CardTitle className="text-base">3. Cleaning Preview & Validation</CardTitle>
                <CardDescription>
                  Review cleaned records and warnings before committing idempotent upserts.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="accent"
                disabled={committing || preview.summary.validCount === 0}
                onClick={handleCommit}
              >
                {committing ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <FileSpreadsheet className="h-4 w-4 mr-1.5" />
                )}
                Import {preview.summary.validCount} Clean{" "}
                {entityType === "buyers" ? "Buyers" : "Products"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div className="rounded-xl border bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Input Rows</div>
                <div className="text-xl font-bold">{preview.summary.inputCount}</div>
              </div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="text-xs text-emerald-700">Ready to Import</div>
                <div className="text-xl font-bold text-emerald-800">{preview.summary.validCount}</div>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Merged Dups</div>
                <div className="text-xl font-bold">{preview.summary.mergedCount}</div>
              </div>
              <div className="rounded-xl border bg-slate-50 p-3">
                <div className="text-xs text-slate-500">Dropped Rows</div>
                <div className="text-xl font-bold">{preview.summary.droppedCount}</div>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <div className="text-xs text-amber-800">Warnings</div>
                <div className="text-xl font-bold text-amber-900">
                  {preview.validationWarnings.length}
                </div>
              </div>
            </div>

            <Tabs defaultValue="preview">
              <TabsList>
                <TabsTrigger value="preview">
                  Preview ({preview.previewRows.length})
                </TabsTrigger>
                <TabsTrigger value="warnings">
                  Warnings ({preview.validationWarnings.length})
                </TabsTrigger>
                <TabsTrigger value="review">
                  Dropped / Merged / Flagged ({preview.reviewItems.length})
                </TabsTrigger>
              </TabsList>

              <TabsContent value="preview" className="overflow-x-auto border rounded-xl mt-3">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-left">
                    <tr>
                      {entityType === "buyers" ? (
                        <>
                          <th className="p-2">Name</th>
                          <th className="p-2">Type</th>
                          <th className="p-2">Phone</th>
                          <th className="p-2">City / Area</th>
                          <th className="p-2">Grade</th>
                          <th className="p-2">GSTIN</th>
                        </>
                      ) : (
                        <>
                          <th className="p-2">Product</th>
                          <th className="p-2">Company</th>
                          <th className="p-2">Pack</th>
                          <th className="p-2">MRP</th>
                          <th className="p-2">Rate</th>
                          <th className="p-2">GST %</th>
                          <th className="p-2">Stock</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {preview.previewRows.map((row, i) => (
                      <tr key={i} className="hover:bg-slate-50">
                        {entityType === "buyers" ? (
                          <>
                            <td className="p-2 font-medium">{String(row.name || "")}</td>
                            <td className="p-2">{String(row.type || "")}</td>
                            <td className="p-2">{String(row.phone || "—")}</td>
                            <td className="p-2">
                              {[row.area, row.city].filter(Boolean).join(", ") || "—"}
                            </td>
                            <td className="p-2">
                              {row.grade ? (
                                <Badge variant="secondary">{String(row.grade)}</Badge>
                              ) : (
                                "—"
                              )}
                            </td>
                            <td className="p-2">{String(row.gstin || "—")}</td>
                          </>
                        ) : (
                          <>
                            <td className="p-2 font-medium">{String(row.name || "")}</td>
                            <td className="p-2">{String(row.company || "—")}</td>
                            <td className="p-2">{String(row.pack || "—")}</td>
                            <td className="p-2">{row.mrp != null ? `₹${row.mrp}` : "—"}</td>
                            <td className="p-2 font-semibold">₹{String(row.rate ?? 0)}</td>
                            <td className="p-2">{String(row.gst_percent ?? 0)}%</td>
                            <td className="p-2">{String(row.stock_status || "")}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabsContent>

              <TabsContent value="warnings" className="mt-3 space-y-2 max-h-64 overflow-y-auto">
                {preview.validationWarnings.length === 0 ? (
                  <p className="text-xs text-slate-500 p-3">No validation warnings.</p>
                ) : (
                  preview.validationWarnings.map((w, i) => (
                    <div
                      key={i}
                      className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2 text-xs"
                    >
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">{w.rowName}:</span> {w.message}
                      </div>
                    </div>
                  ))
                )}
              </TabsContent>

              <TabsContent value="review" className="mt-3 overflow-x-auto border rounded-xl max-h-64 overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-slate-100 text-left">
                    <tr>
                      <th className="p-2">Row</th>
                      <th className="p-2">Action</th>
                      <th className="p-2">Record</th>
                      <th className="p-2">Reason</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {preview.reviewItems.map((r, i) => (
                      <tr key={i}>
                        <td className="p-2">{r.row_number}</td>
                        <td className="p-2">
                          <Badge variant="outline">{r.action}</Badge>
                        </td>
                        <td className="p-2 font-medium">{r.record_name || "—"}</td>
                        <td className="p-2">{r.reason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabsContent>
            </Tabs>
          </CardContent>
        </Card>
      )}

      {/* Commit Result Summary */}
      {commitResult && (
        <Card className="border-emerald-300 bg-emerald-50/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
              Import Complete: {commitResult.summary.sourceFile}
            </CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div className="rounded-lg bg-white p-3 border">
              <div className="text-slate-500">Inserted</div>
              <div className="text-lg font-bold text-emerald-700">
                {commitResult.summary.insertedCount}
              </div>
            </div>
            <div className="rounded-lg bg-white p-3 border">
              <div className="text-slate-500">Updated</div>
              <div className="text-lg font-bold text-teal-700">
                {commitResult.summary.updatedCount}
              </div>
            </div>
            <div className="rounded-lg bg-white p-3 border">
              <div className="text-slate-500">Skipped</div>
              <div className="text-lg font-bold">{commitResult.summary.skippedCount}</div>
            </div>
            <div className="rounded-lg bg-white p-3 border">
              <div className="text-slate-500">Errors</div>
              <div className="text-lg font-bold text-red-600">
                {commitResult.summary.errorCount}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Import History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-teal-600" />
            Import History
          </CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {logs.length === 0 ? (
            <p className="text-xs text-slate-500">No imports recorded yet.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-slate-100 text-left">
                <tr>
                  <th className="p-2">Date</th>
                  <th className="p-2">Type</th>
                  <th className="p-2">Source File</th>
                  <th className="p-2">Total</th>
                  <th className="p-2">Inserted</th>
                  <th className="p-2">Updated</th>
                  <th className="p-2">Errors</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="p-2 whitespace-nowrap">
                      {new Date(log.created_at).toLocaleString("en-IN")}
                    </td>
                    <td className="p-2 capitalize font-semibold">{log.entity_type}</td>
                    <td className="p-2">{log.source_file}</td>
                    <td className="p-2">{log.total_rows}</td>
                    <td className="p-2 text-emerald-700 font-semibold">{log.inserted_count}</td>
                    <td className="p-2 text-teal-700 font-semibold">{log.updated_count}</td>
                    <td className="p-2 text-red-600">{log.error_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
