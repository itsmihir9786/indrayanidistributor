"use client";

import { Suspense, useEffect, useState, useCallback } from "react";
import { useSearchParams } from "next/navigation";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Edit3,
  GitMerge,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { GradeBadge } from "@/components/admin/GradeBadge";
import type { BuyerGrade, BuyerRow, BuyerType, PendingRegistrationRow } from "@/lib/supabase/types";

const GRADES: BuyerGrade[] = ["A", "B", "C", "D", "E", "F"];

const EMPTY_BUYER = {
  name: "",
  type: "medical" as BuyerType,
  grade: "" as "" | BuyerGrade,
  grade_notes: "",
  contact_person: "",
  phone: "",
  whatsapp: "",
  email: "",
  address: "",
  area: "",
  city: "",
  gstin: "",
  drug_licence_no: "",
  active: true,
};

function AdminBuyersContent() {
  const searchParams = useSearchParams();
  const initialTab = searchParams.get("tab") === "registrations" ? "registrations" : "buyers";

  const [buyers, setBuyers] = useState<BuyerRow[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 30;
  const [loading, setLoading] = useState(true);

  const [q, setQ] = useState("");
  const [gradeFilter, setGradeFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [sort, setSort] = useState("name");

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [mergeOpen, setMergeOpen] = useState(false);
  const [primaryMergeId, setPrimaryMergeId] = useState("");
  const [merging, setMerging] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<BuyerRow | null>(null);
  const [form, setForm] = useState(EMPTY_BUYER);
  const [saving, setSaving] = useState(false);

  const [registrations, setRegistrations] = useState<PendingRegistrationRow[]>([]);

  const loadBuyers = useCallback(async () => {
    setLoading(true);
    try {
      const sp = new URLSearchParams({
        page: String(page),
        pageSize: String(pageSize),
        sort,
      });
      if (q.trim()) sp.set("q", q.trim());
      if (gradeFilter) sp.set("grade", gradeFilter);
      if (typeFilter) sp.set("type", typeFilter);

      const res = await fetch(`/api/admin/buyers?${sp.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setBuyers(data.buyers || []);
        setTotalCount(data.totalCount || 0);
      }
    } finally {
      setLoading(false);
    }
  }, [page, q, gradeFilter, typeFilter, sort]);

  const loadRegistrations = useCallback(async () => {
    const res = await fetch("/api/admin/registrations");
    if (res.ok) {
      const data = await res.json();
      setRegistrations(data.registrations || []);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(loadBuyers, 200);
    return () => clearTimeout(t);
  }, [loadBuyers]);

  useEffect(() => {
    loadRegistrations();
  }, [loadRegistrations]);

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_BUYER);
    setDialogOpen(true);
  };

  const openEdit = (b: BuyerRow) => {
    setEditing(b);
    setForm({
      name: b.name,
      type: b.type,
      grade: b.grade || "",
      grade_notes: b.grade_notes || "",
      contact_person: b.contact_person || "",
      phone: b.phone || "",
      whatsapp: b.whatsapp || "",
      email: b.email || "",
      address: b.address || "",
      area: b.area || "",
      city: b.city || "",
      gstin: b.gstin || "",
      drug_licence_no: b.drug_licence_no || "",
      active: b.active,
    });
    setDialogOpen(true);
  };

  const handleSaveBuyer = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name,
        type: form.type,
        grade: form.grade || null,
        grade_notes: form.grade_notes || null,
        contact_person: form.contact_person || null,
        phone: form.phone || null,
        whatsapp: form.whatsapp || null,
        email: form.email || null,
        address: form.address || null,
        area: form.area || null,
        city: form.city || null,
        gstin: form.gstin || null,
        drug_licence_no: form.drug_licence_no || null,
        active: form.active,
      };
      const res = await fetch(
        editing ? `/api/admin/buyers/${editing.id}` : "/api/admin/buyers",
        {
          method: editing ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save buyer");
        return;
      }
      toast.success(editing ? "Buyer updated" : "Buyer added");
      setDialogOpen(false);
      await loadBuyers();
    } finally {
      setSaving(false);
    }
  };

  const handleQuickGrade = async (buyerId: string, nextGrade: string) => {
    const gradeVal = nextGrade === "" ? null : (nextGrade as BuyerGrade);
    const res = await fetch(`/api/admin/buyers/${buyerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ grade: gradeVal }),
    });
    if (!res.ok) {
      toast.error("Failed to update grade");
      return;
    }
    setBuyers((prev) => prev.map((b) => (b.id === buyerId ? { ...b, grade: gradeVal } : b)));
    toast.success(`Grade updated to ${gradeVal || "Ungraded"}`);
  };

  const handleDeleteBuyer = async (b: BuyerRow) => {
    if (!confirm(`Delete buyer "${b.name}"?`)) return;
    const res = await fetch(`/api/admin/buyers/${b.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      toast.error(data.error || "Delete failed");
      return;
    }
    toast.success("Buyer deleted");
    await loadBuyers();
  };

  const handleMergeConfirm = async () => {
    const ids = Array.from(selectedIds);
    if (ids.length < 2 || !primaryMergeId) return;
    setMerging(true);
    try {
      const res = await fetch("/api/admin/buyers/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          primaryId: primaryMergeId,
          duplicateIds: ids.filter((id) => id !== primaryMergeId),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Merge failed");
        return;
      }
      toast.success(`Merged ${data.mergedCount} duplicate buyer(s)`);
      setMergeOpen(false);
      setSelectedIds(new Set());
      await loadBuyers();
    } finally {
      setMerging(false);
    }
  };

  const handleReviewRegistration = async (id: string, action: "approve" | "reject") => {
    const res = await fetch(`/api/admin/registrations/${id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!res.ok) {
      toast.error("Failed to review registration");
      return;
    }
    toast.success(action === "approve" ? "Buyer approved & added!" : "Request rejected");
    await Promise.all([loadRegistrations(), loadBuyers()]);
  };

  const pendingCount = registrations.filter((r) => r.status === "pending").length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Buyers &amp; Internal Grades</h1>
          <p className="text-sm text-slate-500">
            Manage registered buyers, assign internal A–F grades, merge duplicates, and review
            registration requests.
          </p>
        </div>
        <Button type="button" onClick={openAdd} className="bg-teal-600 hover:bg-teal-700">
          <Plus className="h-4 w-4 mr-1.5" />
          Add Buyer
        </Button>
      </div>

      <Tabs defaultValue={initialTab}>
        <TabsList>
          <TabsTrigger value="buyers">Buyers ({totalCount})</TabsTrigger>
          <TabsTrigger value="registrations">
            Pending Registrations {pendingCount > 0 ? `(${pendingCount})` : ""}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="buyers" className="space-y-4 mt-4">
          {/* Filters */}
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
            <div className="grid gap-3 sm:grid-cols-5">
              <div className="relative sm:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search buyer name, phone, city..."
                  className="pl-9 text-xs"
                />
              </div>
              <select
                value={gradeFilter}
                onChange={(e) => {
                  setGradeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
              >
                <option value="">All Grades</option>
                {GRADES.map((g) => (
                  <option key={g} value={g}>
                    Grade {g}
                  </option>
                ))}
                <option value="ungraded">Ungraded</option>
              </select>
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setPage(1);
                }}
                className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
              >
                <option value="">All Types</option>
                <option value="medical">Medical</option>
                <option value="hospital">Hospital</option>
                <option value="clinic">Clinic</option>
                <option value="other">Other</option>
              </select>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                className="h-10 rounded-md border border-input bg-white px-3 text-xs font-medium"
              >
                <option value="name">Sort: Name A–Z</option>
                <option value="grade_asc">Sort: Grade A → F</option>
                <option value="grade_desc">Sort: Grade F → A</option>
              </select>
            </div>

            {selectedIds.size >= 2 && (
              <div className="flex items-center justify-between rounded-xl bg-teal-50 px-3 py-2 text-xs">
                <span className="font-bold text-teal-900">
                  {selectedIds.size} buyers selected for duplicate merge
                </span>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    setPrimaryMergeId(Array.from(selectedIds)[0]);
                    setMergeOpen(true);
                  }}
                  className="bg-teal-600 hover:bg-teal-700 h-7 text-xs"
                >
                  <GitMerge className="h-3.5 w-3.5 mr-1" />
                  Merge Selected
                </Button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            {loading ? (
              <div className="p-4 space-y-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
            ) : (
              <table className="w-full text-xs">
                <thead className="bg-slate-50 text-left text-slate-600 border-b">
                  <tr>
                    <th className="p-3 w-8">Sel</th>
                    <th className="p-3">Buyer</th>
                    <th className="p-3">Phone / City</th>
                    <th className="p-3">Internal Grade</th>
                    <th className="p-3">Quick Grade</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {buyers.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="p-3">
                        <input
                          type="checkbox"
                          checked={selectedIds.has(b.id)}
                          onChange={() =>
                            setSelectedIds((prev) => {
                              const next = new Set(prev);
                              if (next.has(b.id)) next.delete(b.id);
                              else next.add(b.id);
                              return next;
                            })
                          }
                        />
                      </td>
                      <td className="p-3">
                        <p className="font-bold text-slate-900">{b.name}</p>
                        <p className="text-[11px] text-slate-500 capitalize">
                          {b.type}
                          {b.gstin ? ` · GSTIN ${b.gstin}` : ""}
                        </p>
                      </td>
                      <td className="p-3 text-slate-700">
                        <p>{b.phone || "—"}</p>
                        <p className="text-[11px] text-slate-500">
                          {[b.area, b.city].filter(Boolean).join(", ") || "—"}
                        </p>
                      </td>
                      <td className="p-3">
                        <GradeBadge grade={b.grade} />
                      </td>
                      <td className="p-3">
                        <select
                          value={b.grade || ""}
                          onChange={(e) => handleQuickGrade(b.id, e.target.value)}
                          className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold"
                        >
                          <option value="">Ungraded</option>
                          {GRADES.map((g) => (
                            <option key={g} value={g}>
                              Grade {g}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap space-x-1">
                        <Button type="button" size="sm" variant="ghost" onClick={() => openEdit(b)}>
                          <Edit3 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="text-red-600"
                          onClick={() => handleDeleteBuyer(b)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </td>
                    </tr>
                  ))}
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
        </TabsContent>

        <TabsContent value="registrations" className="mt-4 space-y-3">
          {registrations.length === 0 ? (
            <p className="rounded-2xl border bg-white p-8 text-center text-sm text-slate-500">
              No registration requests yet.
            </p>
          ) : (
            registrations.map((reg) => (
              <div
                key={reg.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div className="space-y-1 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-slate-900">{reg.name}</span>
                    <Badge variant="outline" className="capitalize">
                      {reg.type}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        reg.status === "pending"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : reg.status === "approved"
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-red-50 text-red-700 border-red-200"
                      }
                    >
                      {reg.status}
                    </Badge>
                  </div>
                  <p className="text-slate-600">
                    Phone: <strong>{reg.phone}</strong> · City: {reg.city || "—"}
                    {reg.contact_person ? ` · Contact: ${reg.contact_person}` : ""}
                  </p>
                  {reg.address && <p className="text-slate-500">{reg.address}</p>}
                  {(reg.gstin || reg.drug_licence_no) && (
                    <p className="text-slate-500">
                      GSTIN: {reg.gstin || "—"} · DL: {reg.drug_licence_no || "—"}
                    </p>
                  )}
                </div>

                {reg.status === "pending" && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleReviewRegistration(reg.id, "approve")}
                      className="bg-emerald-600 hover:bg-emerald-700 text-xs"
                    >
                      <Check className="h-3.5 w-3.5 mr-1" />
                      Approve &amp; Add Buyer
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleReviewRegistration(reg.id, "reject")}
                      className="text-red-600 text-xs"
                    >
                      <X className="h-3.5 w-3.5 mr-1" />
                      Reject
                    </Button>
                  </div>
                )}
              </div>
            ))
          )}
        </TabsContent>
      </Tabs>

      {/* Add/Edit Buyer Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? "Edit Buyer" : "Add Buyer"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveBuyer} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2 space-y-1">
                <Label>Buyer Name *</Label>
                <Input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label>Type</Label>
                <select
                  value={form.type}
                  onChange={(e) => setForm({ ...form, type: e.target.value as BuyerType })}
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="medical">Medical</option>
                  <option value="hospital">Hospital</option>
                  <option value="clinic">Clinic</option>
                  <option value="other">Other</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Internal Grade (A–F)</Label>
                <select
                  value={form.grade}
                  onChange={(e) =>
                    setForm({ ...form, grade: e.target.value as "" | BuyerGrade })
                  }
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="">Ungraded</option>
                  {GRADES.map((g) => (
                    <option key={g} value={g}>
                      Grade {g}
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label>Internal Grade Notes</Label>
                <Input
                  value={form.grade_notes}
                  onChange={(e) => setForm({ ...form, grade_notes: e.target.value })}
                  placeholder="Credit terms, payment history note (never shown to buyer)"
                />
              </div>
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>WhatsApp</Label>
                <Input
                  value={form.whatsapp}
                  onChange={(e) => setForm({ ...form, whatsapp: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Contact Person</Label>
                <Input
                  value={form.contact_person}
                  onChange={(e) => setForm({ ...form, contact_person: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Area</Label>
                <Input
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>City</Label>
                <Input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label>Address</Label>
                <Input
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>GSTIN</Label>
                <Input
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Drug Licence No</Label>
                <Input
                  value={form.drug_licence_no}
                  onChange={(e) => setForm({ ...form, drug_licence_no: e.target.value })}
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold pt-1">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm({ ...form, active: e.target.checked })}
              />
              Active Buyer Account
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="bg-teal-600 hover:bg-teal-700">
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Save Buyer
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Merge Duplicates Dialog */}
      <Dialog open={mergeOpen} onOpenChange={setMergeOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Merge Duplicate Buyers</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <p className="text-slate-600">
              Choose the primary buyer record to keep. Missing fields and existing orders from the
              other selected buyer(s) will be merged into it.
            </p>
            <div className="space-y-2">
              {Array.from(selectedIds).map((id) => {
                const b = buyers.find((x) => x.id === id);
                if (!b) return null;
                return (
                  <label
                    key={id}
                    className="flex items-center gap-2.5 rounded-xl border p-2.5 cursor-pointer hover:bg-slate-50"
                  >
                    <input
                      type="radio"
                      name="primaryMerge"
                      checked={primaryMergeId === id}
                      onChange={() => setPrimaryMergeId(id)}
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900">{b.name}</p>
                      <p className="text-slate-500">
                        {[b.phone, b.city].filter(Boolean).join(" · ") || "No phone/city"}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setMergeOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={merging}
                onClick={handleMergeConfirm}
                className="bg-teal-600 hover:bg-teal-700"
              >
                {merging && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Merge Records
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AdminBuyersPage() {
  return (
    <Suspense fallback={<Skeleton className="h-64 w-full rounded-2xl" />}>
      <AdminBuyersContent />
    </Suspense>
  );
}
