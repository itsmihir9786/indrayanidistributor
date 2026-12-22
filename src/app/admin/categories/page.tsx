"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Edit3,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ALL_CATEGORY_NAMES, ORDERED_CATEGORIES } from "@/lib/categories/constants";
import type { CategoryRuleRow } from "@/lib/supabase/types";

interface CategoryCountItem {
  name: string;
  sortOrder: number;
  isHidden: boolean;
  count: number;
}

const EMPTY_RULE = {
  pattern: "",
  match_type: "keyword" as "keyword" | "regex",
  field: "name" as "name" | "pack" | "name_or_pack",
  category: ORDERED_CATEGORIES[0] as string,
  priority: "50",
  confidence: "0.9",
  enabled: true,
  notes: "",
};

export default function AdminCategoryRulesPage() {
  const [tableReady, setTableReady] = useState(true);
  const [rules, setRules] = useState<CategoryRuleRow[]>([]);
  const [categoryCounts, setCategoryCounts] = useState<CategoryCountItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [rerunning, setRerunning] = useState(false);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<CategoryRuleRow | null>(null);
  const [form, setForm] = useState(EMPTY_RULE);
  const [saving, setSaving] = useState(false);

  const loadRules = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/category-rules");
      if (res.ok) {
        const data = await res.json();
        setTableReady(Boolean(data.tableReady));
        setRules(data.rules || []);
        setCategoryCounts(data.categoryCounts || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const openAdd = () => {
    setEditingRule(null);
    setForm(EMPTY_RULE);
    setDialogOpen(true);
  };

  const openEdit = (r: CategoryRuleRow) => {
    setEditingRule(r);
    setForm({
      pattern: r.pattern,
      match_type: r.match_type,
      field: r.field,
      category: r.category,
      priority: String(r.priority),
      confidence: String(r.confidence ?? 0.9),
      enabled: r.enabled,
      notes: r.notes || "",
    });
    setDialogOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        pattern: form.pattern,
        match_type: form.match_type,
        field: form.field,
        category: form.category,
        priority: Number(form.priority || 50),
        confidence: Number(form.confidence || 0.9),
        enabled: form.enabled,
        notes: form.notes || null,
      };
      const res = await fetch(
        editingRule
          ? `/api/admin/category-rules/${editingRule.id}`
          : "/api/admin/category-rules",
        {
          method: editingRule ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Failed to save rule");
        return;
      }
      toast.success(editingRule ? "Rule updated" : "Rule created");
      setDialogOpen(false);
      await loadRules();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleEnabled = async (r: CategoryRuleRow, nextEnabled: boolean) => {
    if (!tableReady) return;
    const res = await fetch(`/api/admin/category-rules/${r.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: nextEnabled }),
    });
    if (!res.ok) {
      toast.error("Failed to toggle rule");
      return;
    }
    setRules((prev) =>
      prev.map((row) => (row.id === r.id ? { ...row, enabled: nextEnabled } : row))
    );
    toast.success(`Rule ${nextEnabled ? "enabled" : "disabled"}`);
  };

  const handleDeleteRule = async (r: CategoryRuleRow) => {
    if (!confirm(`Delete rule for "${r.category}"?`)) return;
    const res = await fetch(`/api/admin/category-rules/${r.id}`, { method: "DELETE" });
    if (!res.ok) {
      toast.error("Failed to delete rule");
      return;
    }
    toast.success("Rule deleted");
    await loadRules();
  };

  const handleRerunUncategorised = async () => {
    setRerunning(true);
    try {
      const res = await fetch("/api/admin/category-rules/rerun", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        toast.error(data.error || "Unable to re-run rules");
        return;
      }
      toast.success(
        `Scanned ${data.scanned} uncategorised item(s): ${data.updated} classified, ${data.stillUncategorised} still uncategorised.`
      );
      await loadRules();
    } finally {
      setRerunning(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-28 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Button asChild variant="outline" size="sm" className="mt-0.5 bg-white">
            <Link href="/admin/products">
              <ArrowLeft className="h-4 w-4 mr-1" />
              Products
            </Link>
          </Button>
          <div>
            <h1 className="text-2xl font-extrabold text-slate-900">Category Rules</h1>
            <p className="text-sm text-slate-500">
              Manage keyword/regex rules for the 18 official categories. Manual product categories
              are never overwritten.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={handleRerunUncategorised}
            disabled={!tableReady || rerunning}
            className="bg-white"
          >
            {rerunning ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <Play className="h-4 w-4 text-teal-600 mr-1.5" />
            )}
            Re-run rules on uncategorised only
          </Button>
          <Button
            type="button"
            onClick={openAdd}
            disabled={!tableReady}
            className="bg-teal-600 hover:bg-teal-700"
          >
            <Plus className="h-4 w-4 mr-1.5" />
            Add Rule
          </Button>
        </div>
      </div>

      {!tableReady && (
        <div className="flex items-start gap-2.5 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
          <div>
            <p className="font-bold">Migration 0005 not applied yet</p>
            <p className="mt-0.5 text-amber-900">
              Run <code className="font-mono">supabase/migrations/0005_categories_and_rules.sql</code>{" "}
              in Supabase SQL Editor to enable editing rules and saving category provenance.
              Showing default built-in rules below as read-only preview.
            </p>
          </div>
        </div>
      )}

      {/* 18 Official Categories + Uncategorised Counts */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <CardTitle className="text-base">18 Official Categories (+ Uncategorised)</CardTitle>
              <CardDescription>
                Live product counts across all active &amp; inactive items.
              </CardDescription>
            </div>
            <Button type="button" variant="ghost" size="sm" onClick={loadRules}>
              <RefreshCw className="h-4 w-4" />
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-2 grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
            {categoryCounts.map((c) => (
              <div
                key={c.name}
                className={`rounded-xl border px-3 py-2 text-xs ${
                  c.isHidden
                    ? "border-amber-200 bg-amber-50/70 text-amber-900"
                    : "border-slate-200 bg-slate-50/60 text-slate-800"
                }`}
              >
                <p className="font-bold truncate">
                  {c.isHidden ? c.name : `${c.sortOrder}. ${c.name}`}
                </p>
                <p className="text-[11px] text-slate-500">{c.count} items</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Editable Rules Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Classification Rules ({rules.length})</CardTitle>
          <CardDescription>
            Evaluated in ascending priority order (lower priority number runs first).
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-xs">
            <thead className="border-y bg-slate-50 text-left text-slate-600">
              <tr>
                <th className="p-3">Priority</th>
                <th className="p-3">Category</th>
                <th className="p-3">Type / Field</th>
                <th className="p-3">Pattern</th>
                <th className="p-3">Conf.</th>
                <th className="p-3">Enabled</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rules.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="p-3 font-mono font-bold text-slate-700">{r.priority}</td>
                  <td className="p-3 whitespace-nowrap">
                    <Badge variant="outline" className="border-teal-200 bg-teal-50 text-teal-800">
                      {r.category}
                    </Badge>
                  </td>
                  <td className="p-3 whitespace-nowrap text-slate-600">
                    <span className="font-semibold uppercase">{r.match_type}</span> · {r.field}
                  </td>
                  <td className="p-3 max-w-[260px]">
                    <code className="block truncate rounded bg-slate-100 px-2 py-1 text-[11px] text-slate-800">
                      {r.pattern}
                    </code>
                    {r.notes && <p className="mt-0.5 text-[11px] text-slate-500">{r.notes}</p>}
                  </td>
                  <td className="p-3 font-mono">{Math.round(Number(r.confidence ?? 0.9) * 100)}%</td>
                  <td className="p-3">
                    <Switch
                      checked={r.enabled}
                      disabled={!tableReady}
                      onCheckedChange={(v) => handleToggleEnabled(r, v)}
                    />
                  </td>
                  <td className="p-3 text-right whitespace-nowrap space-x-1">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={!tableReady}
                      onClick={() => openEdit(r)}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="text-red-600"
                      disabled={!tableReady}
                      onClick={() => handleDeleteRule(r)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Add/Edit Rule Modal */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingRule ? "Edit Category Rule" : "Add Category Rule"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveRule} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Target Category *</Label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  {ALL_CATEGORY_NAMES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label>Match Type</Label>
                <select
                  value={form.match_type}
                  onChange={(e) =>
                    setForm({ ...form, match_type: e.target.value as "keyword" | "regex" })
                  }
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="keyword">Keyword (substring)</option>
                  <option value="regex">Regex (case-insensitive)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label>Field</Label>
                <select
                  value={form.field}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      field: e.target.value as "name" | "pack" | "name_or_pack",
                    })
                  }
                  className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm"
                >
                  <option value="name">Product Name</option>
                  <option value="pack">Pack</option>
                  <option value="name_or_pack">Name or Pack</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>Priority</Label>
                  <Input
                    type="number"
                    min={1}
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label>Confidence</Label>
                  <Input
                    type="number"
                    step="0.05"
                    min={0}
                    max={1}
                    value={form.confidence}
                    onChange={(e) => setForm({ ...form, confidence: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label>Pattern *</Label>
                <Input
                  value={form.pattern}
                  onChange={(e) => setForm({ ...form, pattern: e.target.value })}
                  placeholder={form.match_type === "keyword" ? "e.g. SYRUP" : "e.g. \\b(band|gauze)\\b"}
                  required
                />
              </div>
              <div className="sm:col-span-2 space-y-1">
                <Label>Notes</Label>
                <Input
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  placeholder="Optional description"
                />
              </div>
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold pt-1">
              <input
                type="checkbox"
                checked={form.enabled}
                onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
              />
              Rule enabled
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={saving} className="bg-teal-600 hover:bg-teal-700">
                {saving && <Loader2 className="h-4 w-4 animate-spin mr-1" />}
                Save Rule
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
