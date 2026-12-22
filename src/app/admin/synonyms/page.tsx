"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpenCheck,
  CheckCircle2,
  Loader2,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import type { SearchSynonymRow } from "@/lib/supabase/types";

export default function AdminSearchSynonymsPage() {
  const [synonyms, setSynonyms] = useState<SearchSynonymRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [migrationRequired, setMigrationRequired] = useState(false);

  const [filterMode, setFilterMode] = useState<"all" | "review" | "enabled" | "disabled">("all");
  const [query, setQuery] = useState("");

  const [term, setTerm] = useState("");
  const [alias, setAlias] = useState("");
  const [notes, setNotes] = useState("");
  const [adding, setAdding] = useState(false);

  const loadSynonyms = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/search-synonyms");
      if (!res.ok) return;
      const data = await res.json();
      setSynonyms(Array.isArray(data.synonyms) ? data.synonyms : []);
      setMigrationRequired(Boolean(data.migrationRequired));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSynonyms();
  }, [loadSynonyms]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return synonyms.filter((s) => {
      if (filterMode === "review" && !s.needs_review) return false;
      if (filterMode === "enabled" && !s.enabled) return false;
      if (filterMode === "disabled" && s.enabled) return false;
      if (!q) return true;
      return (
        s.term.toLowerCase().includes(q) ||
        s.alias.toLowerCase().includes(q) ||
        (s.notes || "").toLowerCase().includes(q)
      );
    });
  }, [synonyms, filterMode, query]);

  const reviewCount = useMemo(
    () => synonyms.filter((s) => s.needs_review).length,
    [synonyms]
  );

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!term.trim() || !alias.trim()) {
      toast.error("Both canonical generic/salt term and brand/alias are required.");
      return;
    }

    setAdding(true);
    try {
      const res = await fetch("/api/admin/search-synonyms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: term.trim(),
          alias: alias.trim(),
          notes: notes.trim() || null,
          enabled: true,
          needs_review: false,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(sanitizeClientErrorMessage(data.error, "Unable to add synonym."));
        return;
      }
      toast.success(`Added mapping: ${data.synonym.term} ↔ ${data.synonym.alias}`);
      setTerm("");
      setAlias("");
      setNotes("");
      await loadSynonyms();
    } finally {
      setAdding(false);
    }
  };

  const handlePatch = async (
    id: string,
    patch: Partial<Pick<SearchSynonymRow, "enabled" | "needs_review">>
  ) => {
    const res = await fetch(`/api/admin/search-synonyms/${encodeURIComponent(id)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const data = await res.json();
    if (!res.ok) {
      toast.error(sanitizeClientErrorMessage(data.error, "Failed to update mapping."));
      return;
    }
    setSynonyms((prev) => prev.map((s) => (s.id === id ? data.synonym : s)));
  };

  const handleDelete = async (row: SearchSynonymRow) => {
    const res = await fetch(`/api/admin/search-synonyms/${encodeURIComponent(row.id)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Unable to delete synonym mapping.");
      return;
    }
    toast.success(`Removed "${row.term} ↔ ${row.alias}"`);
    setSynonyms((prev) => prev.filter((s) => s.id !== row.id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Search Synonyms</h1>
          <p className="text-sm text-slate-500">
            Map generic medicine salts to brand names &amp; abbreviations so buyers find products regardless of how they search.
          </p>
        </div>
        {reviewCount > 0 && (
          <Badge variant="outline" className="w-fit border-amber-300 bg-amber-50 text-amber-900">
            {reviewCount} seeded mapping{reviewCount === 1 ? "" : "s"} awaiting review
          </Badge>
        )}
      </div>

      {migrationRequired && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-bold">Database migration pending (previewing built-in defaults)</p>
            <p>
              Run <code>supabase/migrations/0008_search_synonyms.sql</code> in Supabase SQL Editor to store custom edits in the database. Built-in synonyms are already active in live buyer search.
            </p>
          </div>
        </div>
      )}

      {/* Add Synonym Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base flex items-center gap-2">
            <BookOpenCheck className="h-4 w-4 text-teal-600" />
            Add Synonym / Salt Mapping
          </CardTitle>
          <CardDescription>
            Searching either the canonical term or its alias surfaces all linked products across names &amp; compositions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAdd} className="grid gap-3 sm:grid-cols-12 items-end">
            <div className="sm:col-span-3 space-y-1.5">
              <Label htmlFor="syn-term">Canonical Salt / Term *</Label>
              <Input
                id="syn-term"
                value={term}
                placeholder="e.g. paracetamol"
                onChange={(e) => setTerm(e.target.value)}
                disabled={migrationRequired}
              />
            </div>
            <div className="sm:col-span-3 space-y-1.5">
              <Label htmlFor="syn-alias">Brand / Alias *</Label>
              <Input
                id="syn-alias"
                value={alias}
                placeholder="e.g. dolo"
                onChange={(e) => setAlias(e.target.value)}
                disabled={migrationRequired}
              />
            </div>
            <div className="sm:col-span-4 space-y-1.5">
              <Label htmlFor="syn-notes">Notes (optional)</Label>
              <Input
                id="syn-notes"
                value={notes}
                placeholder="e.g. Popular 650mg fever tablet brand"
                onChange={(e) => setNotes(e.target.value)}
                disabled={migrationRequired}
              />
            </div>
            <div className="sm:col-span-2">
              <Button
                type="submit"
                disabled={adding || migrationRequired}
                className="w-full min-h-[40px] bg-teal-600 hover:bg-teal-700"
              >
                {adding ? (
                  <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                ) : (
                  <Plus className="h-4 w-4 mr-1.5" />
                )}
                Add
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Filter & List */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "all", label: `All (${synonyms.length})` },
                  { id: "review", label: `Needs Review (${reviewCount})` },
                  { id: "enabled", label: "Enabled" },
                  { id: "disabled", label: "Disabled" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    filterMode === tab.id
                      ? "bg-teal-600 text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" />
              <Input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filter term or alias..."
                className="pl-8 h-9 text-xs"
              />
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-2">
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No synonym mappings match the current filter.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b text-left text-slate-500 uppercase">
                    <th className="py-2 pr-3">Term (Salt / Generic)</th>
                    <th className="py-2 px-3">Alias / Brand</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Notes</th>
                    <th className="py-2 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {filtered.map((row) => (
                    <tr key={row.id} className="hover:bg-slate-50/70">
                      <td className="py-2.5 pr-3 font-bold text-slate-900">{row.term}</td>
                      <td className="py-2.5 px-3 font-semibold text-teal-800">{row.alias}</td>
                      <td className="py-2.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <Badge variant={row.enabled ? "secondary" : "outline"}>
                            {row.enabled ? "Active" : "Disabled"}
                          </Badge>
                          {row.needs_review && (
                            <Badge
                              variant="outline"
                              className="border-amber-300 bg-amber-50 text-amber-800"
                            >
                              Needs review
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 max-w-xs truncate">
                        {row.notes || "—"}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {row.needs_review && !migrationRequired && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handlePatch(row.id, { needs_review: false })}
                              className="h-7 px-2 text-[11px] text-emerald-700 border-emerald-200 hover:bg-emerald-50"
                            >
                              <CheckCircle2 className="h-3 w-3 mr-1" />
                              Mark reviewed
                            </Button>
                          )}
                          {!migrationRequired && (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handlePatch(row.id, { enabled: !row.enabled })}
                                className="h-7 px-2 text-[11px]"
                              >
                                {row.enabled ? "Disable" : "Enable"}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                aria-label={`Delete ${row.term} alias ${row.alias}`}
                                onClick={() => handleDelete(row)}
                                className="h-7 w-7 p-0 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
