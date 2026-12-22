"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  BookOpenCheck,
  Building2,
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  ExternalLink,
  ImagePlus,
  KeyRound,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageSquare,
  Package,
  Save,
  ShieldCheck,
  Store,
  Tags,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { GradeBadge } from "@/components/admin/GradeBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import {
  getMissingBusinessDetails,
  validateSettingsFields,
  type SettingsValidationErrors,
} from "@/lib/settings/validation";
import type { AppSettingsRow, GradeSettingRow } from "@/lib/supabase/types";
import { formatDateTime } from "@/lib/utils";

interface SettingsOverview {
  businessDetailsComplete: boolean;
  missingBusinessCount: number;
  whatsappConfigured: boolean;
  whatsappTokenSet: boolean;
  whatsappPhoneIdSet: boolean;
  ownerWhatsappSet: boolean;
  maskedOwnerWhatsapp: string | null;
  buyerPasswordSet: boolean;
  adminPasswordSet: boolean;
  adminPasswordLengthOk: boolean;
  templateOwnerName: string;
  templateBuyerName: string;
  totalProductsCount: number;
  imagesAssignedCount: number;
  categoriesAssignedCount: number;
  missingPackCount: number;
}

interface RecentNotificationRow {
  id: string;
  order_id: string | null;
  channel: string;
  status: "sent" | "failed" | "skipped";
  attempts: number;
  error_message: string | null;
  masked_recipient: string | null;
  created_at: string;
}

const DEFAULT_OVERVIEW: SettingsOverview = {
  businessDetailsComplete: false,
  missingBusinessCount: 8,
  whatsappConfigured: false,
  whatsappTokenSet: false,
  whatsappPhoneIdSet: false,
  ownerWhatsappSet: false,
  maskedOwnerWhatsapp: null,
  buyerPasswordSet: false,
  adminPasswordSet: false,
  adminPasswordLengthOk: false,
  templateOwnerName: "order_received_owner",
  templateBuyerName: "order_placed_buyer",
  totalProductsCount: 0,
  imagesAssignedCount: 0,
  categoriesAssignedCount: 0,
  missingPackCount: 0,
};

function serializeSnapshot(app: AppSettingsRow, grades: GradeSettingRow[]): string {
  return JSON.stringify({ app, grades });
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState("overview");
  const [appSettings, setAppSettings] = useState<AppSettingsRow | null>(null);
  const [gradeSettings, setGradeSettings] = useState<GradeSettingRow[]>([]);
  const [overview, setOverview] = useState<SettingsOverview>(DEFAULT_OVERVIEW);
  const [recentNotifications, setRecentNotifications] = useState<RecentNotificationRow[]>([]);
  const [savedSnapshot, setSavedSnapshot] = useState<string>("");

  const [touchedSubmit, setTouchedSubmit] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [testingWhatsapp, setTestingWhatsapp] = useState(false);
  const [testWhatsappResult, setTestWhatsappResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const [revokingSessions, setRevokingSessions] = useState(false);

  const applyResponsePayload = (data: {
    appSettings?: AppSettingsRow;
    gradeSettings?: GradeSettingRow[];
    overview?: SettingsOverview;
    recentNotifications?: RecentNotificationRow[];
  }) => {
    if (data.appSettings) {
      setAppSettings(data.appSettings);
    }
    if (Array.isArray(data.gradeSettings)) {
      setGradeSettings(data.gradeSettings);
    }
    if (data.overview) {
      setOverview(data.overview);
    }
    if (Array.isArray(data.recentNotifications)) {
      setRecentNotifications(data.recentNotifications);
    }
    if (data.appSettings && Array.isArray(data.gradeSettings)) {
      setSavedSnapshot(serializeSnapshot(data.appSettings, data.gradeSettings));
    }
  };

  const refreshSettings = async () => {
    const res = await fetch("/api/admin/settings");
    if (!res.ok) return;
    const data = await res.json();
    applyResponsePayload(data);
  };

  useEffect(() => {
    fetch("/api/admin/settings")
      .then((r) => r.json())
      .then((data) => {
        applyResponsePayload(data);
      })
      .finally(() => setLoading(false));
  }, []);

  const currentSnapshot = useMemo(() => {
    if (!appSettings) return "";
    return serializeSnapshot(appSettings, gradeSettings);
  }, [appSettings, gradeSettings]);

  const hasUnsavedChanges = Boolean(savedSnapshot && currentSnapshot !== savedSnapshot);

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [hasUnsavedChanges]);

  const fieldErrors: SettingsValidationErrors = useMemo(() => {
    if (!appSettings) return {};
    return validateSettingsFields({
      shop_name: appSettings.shop_name,
      shop_dlno: appSettings.shop_dlno,
      shop_gstin: appSettings.shop_gstin,
      shop_phone: appSettings.shop_phone,
      shop_whatsapp: appSettings.shop_whatsapp,
      admin_whatsapp: null,
      admin_email: null,
    });
  }, [appSettings]);

  const missingDetails = useMemo(() => {
    if (!appSettings) return [];
    return getMissingBusinessDetails(appSettings);
  }, [appSettings]);

  const handleSave = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!appSettings) return;
    setTouchedSubmit(true);

    if (Object.keys(fieldErrors).length > 0) {
      setActiveTab("business");
      toast.error("Please fix the highlighted validation errors in Business details.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appSettings: {
            show_mrp: Boolean(appSettings.show_mrp),
            show_out_of_stock: Boolean(appSettings.show_out_of_stock),
            store_open: Boolean(appSettings.store_open),
            announcement_text: appSettings.announcement_text || null,
            require_phone_verification: Boolean(appSettings.require_phone_verification),
            send_buyer_confirmations: Boolean(appSettings.send_buyer_confirmations),
            shop_name: appSettings.shop_name,
            shop_phone: appSettings.shop_phone || null,
            shop_whatsapp: appSettings.shop_whatsapp || null,
            shop_address: appSettings.shop_address || null,
            shop_gstin: appSettings.shop_gstin ? appSettings.shop_gstin.trim().toUpperCase() : null,
            shop_dlno: appSettings.shop_dlno || null,
            shop_timings: appSettings.shop_timings || null,
            dispatch_cutoff: appSettings.dispatch_cutoff || null,
            delivery_areas: appSettings.delivery_areas || null,
            min_order_message: appSettings.min_order_message || null,
            return_policy_text: appSettings.return_policy_text || null,
          },
          gradeSettings: gradeSettings.map((g) => ({
            grade: g.grade,
            max_order_value:
              g.max_order_value === null || g.max_order_value === undefined
                ? null
                : Number(g.max_order_value),
            requires_approval: g.requires_approval,
            blocked: g.blocked,
            description: g.description || null,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast.error(sanitizeClientErrorMessage(data.error, "Unable to save settings."));
        return;
      }
      applyResponsePayload(data);
      setTouchedSubmit(false);
      toast.success("Settings saved cleanly");
    } finally {
      setSaving(false);
    }
  };

  const handleTestWhatsapp = async () => {
    setTestingWhatsapp(true);
    setTestWhatsappResult(null);
    try {
      const res = await fetch("/api/admin/notifications/test-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        const ref = data.referenceCode ? ` (Ref: ${data.referenceCode})` : "";
        const msg = `${sanitizeClientErrorMessage(data.error, "WhatsApp test failed.")}${ref}`;
        setTestWhatsappResult({ ok: false, message: msg });
        toast.error(msg);
      } else {
        const msg = data.message || "Test WhatsApp message sent to owner.";
        setTestWhatsappResult({ ok: true, message: msg });
        toast.success(msg);
      }
      await refreshSettings();
    } finally {
      setTestingWhatsapp(false);
    }
  };

  const handleRevokeAllSessions = async () => {
    setRevokingSessions(true);
    try {
      const res = await fetch("/api/admin/sessions/revoke", { method: "POST" });
      if (!res.ok) {
        toast.error("Unable to sign out all sessions right now.");
        return;
      }
      toast.success("All admin sessions signed out.");
      router.replace("/");
      router.refresh();
    } finally {
      setRevokingSessions(false);
      setConfirmRevoke(false);
    }
  };

  const handleGradeChange = (
    grade: string,
    patch: Partial<GradeSettingRow>
  ) => {
    setGradeSettings((prev) =>
      prev.map((g) => (g.grade === grade ? { ...g, ...patch } : g))
    );
  };

  if (loading || !appSettings) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-72 w-full" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-5 pb-24">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold text-slate-900">Portal Settings</h1>
          <p className="text-sm text-slate-500">
            Configure wholesale business profile, storefront visibility, grade limits, WhatsApp alerts, and access tools.
          </p>
        </div>

        <Button
          type="submit"
          disabled={saving}
          className="min-h-[44px] bg-teal-600 hover:bg-teal-700"
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
          ) : (
            <Save className="h-4 w-4 mr-1.5" />
          )}
          Save Changes
        </Button>
      </div>

      {hasUnsavedChanges && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-semibold text-amber-950 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            You have unsaved changes. Remember to save before leaving this page.
          </span>
          <Button
            type="submit"
            size="sm"
            disabled={saving}
            className="bg-amber-600 hover:bg-amber-700 text-white"
          >
            Save now
          </Button>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <TabsList className="w-full justify-start overflow-x-auto h-auto flex-wrap gap-1 bg-slate-100/90 p-1.5">
          <TabsTrigger value="overview" className="min-h-[38px] gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Overview
          </TabsTrigger>
          <TabsTrigger value="business" className="min-h-[38px] gap-1.5">
            <Building2 className="h-3.5 w-3.5" />
            Business details
          </TabsTrigger>
          <TabsTrigger value="storefront" className="min-h-[38px] gap-1.5">
            <Store className="h-3.5 w-3.5" />
            Storefront
          </TabsTrigger>
          <TabsTrigger value="ordering" className="min-h-[38px] gap-1.5">
            <ClipboardList className="h-3.5 w-3.5" />
            Ordering &amp; grades
          </TabsTrigger>
          <TabsTrigger value="whatsapp" className="min-h-[38px] gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" />
            WhatsApp
          </TabsTrigger>
          <TabsTrigger value="access" className="min-h-[38px] gap-1.5">
            <KeyRound className="h-3.5 w-3.5" />
            Access
          </TabsTrigger>
          <TabsTrigger value="tools" className="min-h-[38px] gap-1.5">
            <Database className="h-3.5 w-3.5" />
            Data tools
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: OVERVIEW */}
        <TabsContent value="overview" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Launch &amp; Configuration Checklist</CardTitle>
              <CardDescription>
                Live health overview of store details, WhatsApp delivery, sign-in passwords, and product data.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {/* Business details */}
              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  overview.businessDetailsComplete
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-red-200 bg-red-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Business Details
                  </span>
                  {overview.businessDetailsComplete ? (
                    <Badge className="bg-emerald-600 text-white">Complete</Badge>
                  ) : (
                    <Badge variant="destructive">
                      {overview.missingBusinessCount} missing
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-slate-700">
                  {overview.businessDetailsComplete
                    ? "DL 20B/21B, GSTIN, address, cut-off & return policy filled."
                    : `Complete missing fields in Business details (${missingDetails
                        .slice(0, 2)
                        .map((m) => m.label)
                        .join(", ")}).`}
                </p>
              </div>

              {/* WhatsApp */}
              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  overview.whatsappConfigured
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-red-200 bg-red-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    WhatsApp Cloud API
                  </span>
                  {overview.whatsappConfigured ? (
                    <Badge className="bg-emerald-600 text-white">Configured</Badge>
                  ) : (
                    <Badge variant="destructive">Not configured</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-700">
                  {overview.whatsappConfigured
                    ? `Owner alerts active (${overview.maskedOwnerWhatsapp || "owner set"}).`
                    : "Cloud API token, phone ID, or owner alert number is incomplete. wa.me fallback remains active."}
                </p>
              </div>

              {/* Buyer Shared Password */}
              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  overview.buyerPasswordSet
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-red-200 bg-red-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Buyer Access Password
                  </span>
                  {overview.buyerPasswordSet ? (
                    <Badge className="bg-emerald-600 text-white">Set</Badge>
                  ) : (
                    <Badge variant="destructive">Unset</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-700">
                  {overview.buyerPasswordSet
                    ? "Shared buyer access code is active on the sign-in dialog."
                    : "Buyer sign-in is disabled until the server buyer password is configured."}
                </p>
              </div>

              {/* Admin Login Password */}
              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  overview.adminPasswordSet
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-red-200 bg-red-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Admin Sign-In Password
                  </span>
                  {overview.adminPasswordSet ? (
                    <Badge className="bg-emerald-600 text-white">Set</Badge>
                  ) : (
                    <Badge variant="destructive">Unset</Badge>
                  )}
                </div>
                <p className="text-xs text-slate-700">
                  {overview.adminPasswordSet
                    ? overview.adminPasswordLengthOk
                      ? "Admin sign-in is enabled with a strong password."
                      : "Admin sign-in is enabled (recommend updating to 12+ characters)."
                    : "Admin password login is disabled until set in server env."}
                </p>
              </div>

              {/* Product Images */}
              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  overview.imagesAssignedCount > 0
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-amber-200 bg-amber-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Product Images
                  </span>
                  <Badge variant="secondary">
                    {overview.imagesAssignedCount} / {overview.totalProductsCount}
                  </Badge>
                </div>
                <p className="text-xs text-slate-700">
                  {overview.imagesAssignedCount} of {overview.totalProductsCount} active products have photos attached.
                </p>
              </div>

              {/* Categories & Missing Pack */}
              <div
                className={`rounded-xl border p-4 space-y-1.5 ${
                  overview.categoriesAssignedCount > 0 && overview.missingPackCount === 0
                    ? "border-emerald-200 bg-emerald-50/60"
                    : "border-amber-200 bg-amber-50/60"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                    Categories &amp; Pack Info
                  </span>
                  <Badge variant="secondary">
                    {overview.categoriesAssignedCount} categorised
                  </Badge>
                </div>
                <p className="text-xs text-slate-700">
                  {overview.categoriesAssignedCount} of {overview.totalProductsCount} in official categories ·{" "}
                  <strong>{overview.missingPackCount}</strong> active products missing pack text.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: BUSINESS DETAILS */}
        <TabsContent value="business">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Building2 className="h-4 w-4 text-teal-600" />
                Wholesale Business Details
              </CardTitle>
              <CardDescription>
                Shown on your storefront trust strip, footer, contact page, and printable order sheets.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="shop-name">Distributor Shop Name *</Label>
                <Input
                  id="shop-name"
                  value={appSettings.shop_name}
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, shop_name: e.target.value })
                  }
                  className={fieldErrors.shop_name ? "border-red-400" : ""}
                />
                {fieldErrors.shop_name && (
                  <p className="text-xs text-red-600">{fieldErrors.shop_name}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shop-dlno">Drug Licence No. (20B / 21B) *</Label>
                <Input
                  id="shop-dlno"
                  value={appSettings.shop_dlno || ""}
                  placeholder="e.g. MH-TH2-20B-123456 / 21B-123457"
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, shop_dlno: e.target.value || null })
                  }
                  className={
                    (touchedSubmit || appSettings.shop_dlno !== null) && fieldErrors.shop_dlno
                      ? "border-red-400"
                      : ""
                  }
                />
                {(touchedSubmit || appSettings.shop_dlno !== null) && fieldErrors.shop_dlno && (
                  <p className="text-xs text-red-600">{fieldErrors.shop_dlno}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shop-gstin">GSTIN</Label>
                <Input
                  id="shop-gstin"
                  value={appSettings.shop_gstin || ""}
                  placeholder="15-character GSTIN (e.g. 27ABCDE1234F1Z5)"
                  onChange={(e) =>
                    setAppSettings({
                      ...appSettings,
                      shop_gstin: e.target.value.toUpperCase() || null,
                    })
                  }
                  className={fieldErrors.shop_gstin ? "border-red-400" : ""}
                />
                {fieldErrors.shop_gstin && (
                  <p className="text-xs text-red-600">{fieldErrors.shop_gstin}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shop-phone">Public Store Phone</Label>
                <Input
                  id="shop-phone"
                  value={appSettings.shop_phone || ""}
                  placeholder="10-digit Indian mobile number"
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, shop_phone: e.target.value || null })
                  }
                  className={fieldErrors.shop_phone ? "border-red-400" : ""}
                />
                {fieldErrors.shop_phone && (
                  <p className="text-xs text-red-600">{fieldErrors.shop_phone}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shop-whatsapp">Buyer Support WhatsApp Number</Label>
                <Input
                  id="shop-whatsapp"
                  value={appSettings.shop_whatsapp || ""}
                  placeholder="10-digit WhatsApp for buyer inquiries"
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, shop_whatsapp: e.target.value || null })
                  }
                  className={fieldErrors.shop_whatsapp ? "border-red-400" : ""}
                />
                {fieldErrors.shop_whatsapp && (
                  <p className="text-xs text-red-600">{fieldErrors.shop_whatsapp}</p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="shop-timings">Shop / Order Desk Timings</Label>
                <Input
                  id="shop-timings"
                  value={appSettings.shop_timings || ""}
                  placeholder="e.g. Mon–Sat · 9:30 AM – 8:30 PM"
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, shop_timings: e.target.value || null })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="dispatch-cutoff">Same-Day Dispatch Cut-off</Label>
                <Input
                  id="dispatch-cutoff"
                  value={appSettings.dispatch_cutoff || ""}
                  placeholder="e.g. Orders before 4:00 PM dispatch same evening"
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, dispatch_cutoff: e.target.value || null })
                  }
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="delivery-areas">Delivery Areas</Label>
                <Input
                  id="delivery-areas"
                  value={appSettings.delivery_areas || ""}
                  placeholder="e.g. Kalyan, Dombivli, Ulhasnagar, Ambernath, Bhiwandi"
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, delivery_areas: e.target.value || null })
                  }
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="shop-address">Wholesale Warehouse / Billing Address</Label>
                <Textarea
                  id="shop-address"
                  rows={2}
                  value={appSettings.shop_address || ""}
                  onChange={(e) =>
                    setAppSettings({ ...appSettings, shop_address: e.target.value || null })
                  }
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="return-policy-text">
                  Return, Expiry &amp; Credit Policy Text
                </Label>
                <Textarea
                  id="return-policy-text"
                  rows={3}
                  value={appSettings.return_policy_text || ""}
                  placeholder="State expiry return rules, intact pack norms, and wholesale credit terms."
                  onChange={(e) =>
                    setAppSettings({
                      ...appSettings,
                      return_policy_text: e.target.value || null,
                    })
                  }
                />
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 3: STOREFRONT */}
        <TabsContent value="storefront">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Store className="h-4 w-4 text-teal-600" />
                Buyer Storefront Controls
              </CardTitle>
              <CardDescription>
                Wholesale trade rates, GST percentages, and order totals are strictly hidden from buyers on all pages.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
                <div>
                  <Label htmlFor="switch-show-mrp" className="text-sm font-semibold">
                    Show MRP to buyers
                  </Label>
                  <p className="text-xs text-slate-500">
                    Off by default. Even when enabled, only printed pack MRP is shown — never trade rates or order totals.
                  </p>
                </div>
                <Switch
                  id="switch-show-mrp"
                  checked={Boolean(appSettings.show_mrp)}
                  onCheckedChange={(checked) =>
                    setAppSettings({ ...appSettings, show_mrp: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
                <div>
                  <Label htmlFor="switch-show-oos" className="text-sm font-semibold">
                    Show out-of-stock items in catalogue
                  </Label>
                  <p className="text-xs text-slate-500">
                    When turned off, out-of-stock products are hidden from public catalogue searches.
                  </p>
                </div>
                <Switch
                  id="switch-show-oos"
                  checked={Boolean(appSettings.show_out_of_stock)}
                  onCheckedChange={(checked) =>
                    setAppSettings({ ...appSettings, show_out_of_stock: checked })
                  }
                />
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
                <div>
                  <Label htmlFor="switch-store-open" className="text-sm font-semibold">
                    Store open for orders
                  </Label>
                  <p className="text-xs text-slate-500">
                    Turn off to pause online order submissions with a temporary closed banner across buyer pages.
                  </p>
                </div>
                <Switch
                  id="switch-store-open"
                  checked={Boolean(appSettings.store_open)}
                  onCheckedChange={(checked) =>
                    setAppSettings({ ...appSettings, store_open: checked })
                  }
                />
              </div>

              <div className="space-y-1.5 pt-1">
                <Label htmlFor="announcement-text">Announcement Banner Text</Label>
                <Input
                  id="announcement-text"
                  maxLength={300}
                  value={appSettings.announcement_text || ""}
                  placeholder="Optional notice shown at the top of the storefront (e.g. Sunday dispatch closed)"
                  onChange={(e) =>
                    setAppSettings({
                      ...appSettings,
                      announcement_text: e.target.value || null,
                    })
                  }
                />
                <p className="text-xs text-slate-500">
                  Leave empty to hide the announcement bar.
                </p>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 4: ORDERING & GRADES */}
        <TabsContent value="ordering" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Minimum Order &amp; Checkout Notice</CardTitle>
              <CardDescription>
                Optional instruction displayed to buyers in the cart before submitting an order.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              <Label htmlFor="min-order-msg">Minimum Order Quantity / Value Note</Label>
              <Input
                id="min-order-msg"
                maxLength={300}
                value={appSettings.min_order_message || ""}
                placeholder="e.g. Minimum wholesale dispatch: 5+ strips or full box recommended for outstation orders"
                onChange={(e) =>
                  setAppSettings({
                    ...appSettings,
                    min_order_message: e.target.value || null,
                  })
                }
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Buyer Grade Ordering Rules (A–F)</CardTitle>
              <CardDescription>
                Internal rules enforced automatically on the server when buyers submit orders. Grades are never shown to buyers.
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-xs uppercase text-slate-500">
                    <th className="py-2 pr-3">Grade</th>
                    <th className="py-2 px-3">Max Order Value (₹)</th>
                    <th className="py-2 px-3 text-center">Needs Approval</th>
                    <th className="py-2 px-3 text-center">Blocked</th>
                    <th className="py-2 pl-3">Internal Rule Description</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {gradeSettings.map((g) => (
                    <tr key={g.grade}>
                      <td className="py-3 pr-3">
                        <GradeBadge grade={g.grade} />
                      </td>
                      <td className="py-3 px-3">
                        <Input
                          type="number"
                          min={0}
                          placeholder="Unlimited"
                          value={g.max_order_value === null ? "" : String(g.max_order_value)}
                          onChange={(e) =>
                            handleGradeChange(g.grade, {
                              max_order_value:
                                e.target.value === "" ? null : Number(e.target.value),
                            })
                          }
                          className="h-9 w-36"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={g.requires_approval}
                          onChange={(e) =>
                            handleGradeChange(g.grade, { requires_approval: e.target.checked })
                          }
                          aria-label={`Grade ${g.grade} requires approval`}
                          className="h-4 w-4 accent-teal-600"
                        />
                      </td>
                      <td className="py-3 px-3 text-center">
                        <input
                          type="checkbox"
                          checked={g.blocked}
                          onChange={(e) =>
                            handleGradeChange(g.grade, { blocked: e.target.checked })
                          }
                          aria-label={`Grade ${g.grade} blocked`}
                          className="h-4 w-4 accent-red-600"
                        />
                      </td>
                      <td className="py-3 pl-3">
                        <Input
                          value={g.description || ""}
                          onChange={(e) =>
                            handleGradeChange(g.grade, {
                              description: e.target.value || null,
                            })
                          }
                          className="h-9 min-w-[200px]"
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 5: WHATSAPP (Live Mode Only per Amendment 2) */}
        <TabsContent value="whatsapp" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <MessageSquare className="h-4 w-4 text-emerald-600" />
                WhatsApp Cloud API &amp; Alerts
              </CardTitle>
              <CardDescription>
                Live owner order alerts and optional buyer confirmations (never containing pricing).
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Cloud API Status
                    </span>
                    {overview.whatsappConfigured ? (
                      <Badge className="bg-emerald-600 text-white">Configured</Badge>
                    ) : (
                      <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50">
                        Not configured
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    Token: {overview.whatsappTokenSet ? "Set" : "Not set"} · Phone ID:{" "}
                    {overview.whatsappPhoneIdSet ? "Set" : "Not set"}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Templates: <code>{overview.templateOwnerName}</code>,{" "}
                    <code>{overview.templateBuyerName}</code>
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Owner Alert Number
                    </span>
                    {overview.ownerWhatsappSet ? (
                      <Badge className="bg-emerald-600 text-white">Set in Env</Badge>
                    ) : (
                      <Badge variant="destructive">Missing</Badge>
                    )}
                  </div>
                  <p className="text-sm font-mono font-bold text-slate-900">
                    {overview.maskedOwnerWhatsapp || "Not set in Vercel environment"}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Changeable in Vercel Environment Variables without redeploying code changes.
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-4 rounded-xl border border-slate-200 p-4">
                <div>
                  <Label htmlFor="switch-buyer-confirmations" className="text-sm font-semibold">
                    Send order confirmations to buyers
                  </Label>
                  <p className="text-xs text-slate-500">
                    Off by default so test orders never message real medical shops. When enabled, buyers receive order confirmation with item count only (no rates or totals).
                  </p>
                </div>
                <Switch
                  id="switch-buyer-confirmations"
                  checked={Boolean(appSettings.send_buyer_confirmations)}
                  onCheckedChange={(checked) =>
                    setAppSettings({ ...appSettings, send_buyer_confirmations: checked })
                  }
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={testingWhatsapp}
                  onClick={handleTestWhatsapp}
                  className="min-h-[44px]"
                >
                  {testingWhatsapp ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <MessageSquare className="h-4 w-4 mr-1.5 text-emerald-600" />
                  )}
                  Send test WhatsApp
                </Button>

                {!overview.whatsappConfigured && overview.ownerWhatsappSet && (
                  <Button asChild type="button" variant="outline" className="min-h-[44px]">
                    <a
                      href="/api/admin/notifications/whatsapp-link?test=1"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <ExternalLink className="h-4 w-4 mr-1.5 text-emerald-600" />
                      Open sample wa.me link
                    </a>
                  </Button>
                )}
              </div>

              {testWhatsappResult && (
                <div
                  className={`rounded-xl border p-3 text-xs font-medium flex items-center gap-2 ${
                    testWhatsappResult.ok
                      ? "border-emerald-200 bg-emerald-50 text-emerald-900"
                      : "border-red-200 bg-red-50 text-red-900"
                  }`}
                >
                  {testWhatsappResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                  )}
                  <span>{testWhatsappResult.message}</span>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Last 20 Notifications</CardTitle>
              <CardDescription>
                Most recent WhatsApp delivery attempts, statuses, and sanitized diagnostic codes.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {recentNotifications.length === 0 ? (
                <p className="text-xs text-slate-500">No notification attempts recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b text-left text-slate-500">
                        <th className="py-2 pr-3">Time</th>
                        <th className="py-2 px-3">Order</th>
                        <th className="py-2 px-3">Recipient</th>
                        <th className="py-2 px-3">Status</th>
                        <th className="py-2 px-3">Attempts</th>
                        <th className="py-2 pl-3">Details / Error</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {recentNotifications.map((log) => (
                        <tr key={log.id}>
                          <td className="py-2 pr-3 whitespace-nowrap text-slate-600">
                            {formatDateTime(log.created_at)}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-700">
                            {log.order_id || "—"}
                          </td>
                          <td className="py-2 px-3 font-mono text-slate-700">
                            {log.masked_recipient || "—"}
                          </td>
                          <td className="py-2 px-3">
                            <Badge
                              variant={
                                log.status === "sent"
                                  ? "secondary"
                                  : log.status === "skipped"
                                    ? "outline"
                                    : "destructive"
                              }
                            >
                              {log.status}
                            </Badge>
                          </td>
                          <td className="py-2 px-3 text-slate-700">{log.attempts}</td>
                          <td className="py-2 pl-3 text-slate-600 max-w-xs truncate">
                            {log.error_message || (log.status === "sent" ? "Delivered" : "—")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 6: ACCESS */}
        <TabsContent value="access" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-teal-600" />
                Sign-In Access &amp; Passwords
              </CardTitle>
              <CardDescription>
                Shared passwords are stored strictly as server-side secrets in Vercel and never exposed to browsers.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Buyer Shared Password
                    </span>
                    <Badge className={overview.buyerPasswordSet ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}>
                      {overview.buyerPasswordSet ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    Used on the Buyer sign-in tab after selecting a registered shop.
                  </p>
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
                      Admin Sign-In Password
                    </span>
                    <Badge className={overview.adminPasswordSet ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}>
                      {overview.adminPasswordSet ? "Set" : "Missing"}
                    </Badge>
                  </div>
                  <p className="text-xs text-slate-600">
                    Used on the Admin sign-in tab. Recommended minimum length: 12 characters.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-4 space-y-2 text-xs text-slate-700">
                <p className="font-bold text-slate-900">How to change passwords in Vercel</p>
                <ol className="list-decimal list-inside space-y-1">
                  <li>Open your project in Vercel Dashboard → Settings → Environment Variables.</li>
                  <li>Update the Buyer shared access password or Admin sign-in password variable for Production.</li>
                  <li>Redeploy the latest Production deployment so the new values take effect immediately.</li>
                  <li>Optionally click &ldquo;Sign out all sessions&rdquo; below after rotating the admin password.</li>
                </ol>
              </div>

              <div className="rounded-xl border border-red-200 bg-red-50/60 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-red-950">Sign out all admin sessions</p>
                  <p className="text-xs text-red-800">
                    Invalidates every active admin browser session across devices immediately.
                  </p>
                </div>
                {confirmRevoke ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setConfirmRevoke(false)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      disabled={revokingSessions}
                      onClick={handleRevokeAllSessions}
                    >
                      {revokingSessions && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
                      Confirm Sign Out All
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="destructive"
                    onClick={() => setConfirmRevoke(true)}
                    className="min-h-[44px] shrink-0"
                  >
                    <LogOut className="h-4 w-4 mr-1.5" />
                    Sign out all sessions
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 7: DATA TOOLS */}
        <TabsContent value="tools">
          <Card>
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Database className="h-4 w-4 text-teal-600" />
                Catalogue, Image &amp; Export Tools
              </CardTitle>
              <CardDescription>
                Quick links for bulk imports, image uploads, category classification rules, and order exports.
              </CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <Link
                href="/admin/import"
                className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40 transition"
              >
                <Upload className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Import Buyers &amp; Products</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Upload Marg CSV or Excel sheets to sync product rates, stock, and buyer records.
                  </p>
                </div>
              </Link>

              <Link
                href="/admin/products/import-images"
                className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40 transition"
              >
                <ImagePlus className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Bulk Image Upload &amp; Review</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Match multiple medicine photos or ZIP archives to products by filename.
                  </p>
                </div>
              </Link>

              <Link
                href="/admin/products"
                className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40 transition"
              >
                <Package className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Products &amp; Missing Images</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Filter products without images, fix pack text, or adjust categories manually.
                  </p>
                </div>
              </Link>

              <Link
                href="/admin/categories"
                className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40 transition"
              >
                <Tags className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Category Classification Rules</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Edit keyword/regex rules for the 18 official categories and re-run uncategorised items.
                  </p>
                </div>
              </Link>

              <Link
                href="/admin/synonyms"
                className="flex items-start gap-3 rounded-xl border border-slate-200 p-4 hover:border-teal-300 hover:bg-teal-50/40 transition"
              >
                <BookOpenCheck className="h-5 w-5 text-teal-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-slate-900">Search Synonyms</p>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Manage generic salt-to-brand search mappings and mark seeded rules as reviewed.
                  </p>
                </div>
              </Link>

              <div className="sm:col-span-2 rounded-xl border border-slate-200 bg-slate-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-900">Export All Orders to CSV</p>
                  <p className="text-xs text-slate-600">
                    Downloads full order lines including buyer grades, trade rates, GST %, and estimated totals.
                  </p>
                </div>
                <Button asChild type="button" variant="outline" className="min-h-[44px] bg-white shrink-0">
                  <a href="/api/admin/orders/export" download>
                    <Download className="h-4 w-4 mr-1.5 text-teal-600" />
                    Export all orders to CSV
                  </a>
                </Button>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Sticky Bottom Save Bar */}
      <div className="sticky bottom-3 z-30">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-md">
          <p className="text-xs font-medium text-slate-600">
            {hasUnsavedChanges
              ? "Unsaved changes pending across settings tabs."
              : "All settings are up to date."}
          </p>
          <Button
            type="submit"
            disabled={saving}
            className="min-h-[44px] bg-teal-600 hover:bg-teal-700"
          >
            {saving ? (
              <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
            ) : (
              <Save className="h-4 w-4 mr-1.5" />
            )}
            Save Changes
          </Button>
        </div>
      </div>
    </form>
  );
}
