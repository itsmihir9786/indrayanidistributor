"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Bell,
  Building2,
  CheckCircle2,
  ClipboardList,
  KeyRound,
  Loader2,
  MessageSquare,
  Save,
  ShieldAlert,
  Store,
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
import { Textarea } from "@/components/ui/textarea";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";
import {
  getMissingBusinessDetails,
  validateSettingsFields,
  type SettingsValidationErrors,
} from "@/lib/settings/validation";
import type { AppSettingsRow, GradeSettingRow } from "@/lib/supabase/types";
import { formatDateTime } from "@/lib/utils";

interface NotificationStatus {
  emailConfigured: boolean;
  whatsappConfigured: boolean;
  maskedAdminEmail: string | null;
  maskedAdminWhatsapp?: string | null;
}

interface DemoStatus {
  demoMode: boolean;
  maskedDemoEmail: string | null;
  maskedDemoWhatsapp: string | null;
  whatsappProviderConfigured: boolean;
  hasDemoWhatsappNumber: boolean;
}

interface RecentNotificationRow {
  id: string;
  order_id: string | null;
  channel: "email" | "whatsapp";
  status: "sent" | "failed" | "skipped";
  attempts: number;
  created_at: string;
}

function serializeSnapshot(
  app: AppSettingsRow,
  grades: GradeSettingRow[]
): string {
  return JSON.stringify({
    app,
    grades,
  });
}

export default function AdminSettingsPage() {
  const [appSettings, setAppSettings] = useState<AppSettingsRow | null>(null);
  const [gradeSettings, setGradeSettings] = useState<GradeSettingRow[]>([]);
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>({
    emailConfigured: false,
    whatsappConfigured: false,
    maskedAdminEmail: null,
    maskedAdminWhatsapp: null,
  });
  const [demoStatus, setDemoStatus] = useState<DemoStatus>({
    demoMode: false,
    maskedDemoEmail: null,
    maskedDemoWhatsapp: null,
    whatsappProviderConfigured: false,
    hasDemoWhatsappNumber: false,
  });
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

  const applyResponsePayload = (data: {
    appSettings?: AppSettingsRow;
    gradeSettings?: GradeSettingRow[];
    notificationStatus?: NotificationStatus;
    demoStatus?: DemoStatus;
    recentNotifications?: RecentNotificationRow[];
  }) => {
    if (data.appSettings) {
      setAppSettings(data.appSettings);
    }
    if (Array.isArray(data.gradeSettings)) {
      setGradeSettings(data.gradeSettings);
    }
    if (data.notificationStatus) {
      setNotificationStatus(data.notificationStatus);
    }
    if (data.demoStatus) {
      setDemoStatus(data.demoStatus);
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
      admin_whatsapp: appSettings.admin_whatsapp,
      admin_email: null,
    });
  }, [appSettings]);

  const missingDetails = useMemo(() => {
    if (!appSettings) return [];
    return getMissingBusinessDetails(appSettings);
  }, [appSettings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!appSettings) return;
    setTouchedSubmit(true);

    if (Object.keys(fieldErrors).length > 0) {
      toast.error("Please fix the highlighted validation errors before saving.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          appSettings: {
            show_rates: appSettings.show_rates,
            require_phone_verification: appSettings.require_phone_verification,
            admin_whatsapp: appSettings.admin_whatsapp || null,
            shop_name: appSettings.shop_name,
            shop_phone: appSettings.shop_phone || null,
            shop_whatsapp: appSettings.shop_whatsapp || null,
            shop_address: appSettings.shop_address || null,
            shop_gstin: appSettings.shop_gstin ? appSettings.shop_gstin.trim().toUpperCase() : null,
            shop_dlno: appSettings.shop_dlno || null,
            dispatch_cutoff: appSettings.dispatch_cutoff || null,
            delivery_areas: appSettings.delivery_areas || null,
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
        toast.error(sanitizeClientErrorMessage(data.error, "Failed to save settings."));
        return;
      }
      applyResponsePayload(data);
      setTouchedSubmit(false);
      toast.success("Settings saved");
    } catch (err) {
      toast.error(sanitizeClientErrorMessage(err, "Unable to save settings right now."));
    } finally {
      setSaving(false);
    }
  };

  const handleSendTestWhatsapp = async () => {
    setTestWhatsappResult(null);
    setTestingWhatsapp(true);
    try {
      const res = await fetch("/api/admin/notifications/test-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          adminWhatsappOverride: demoStatus.demoMode
            ? undefined
            : appSettings?.admin_whatsapp?.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = sanitizeClientErrorMessage(
          data.error,
          "Unable to send test WhatsApp message right now."
        );
        setTestWhatsappResult({ ok: false, message: msg });
        toast.error(msg);
      } else {
        const msg = data.message || "Sample WhatsApp alert sent.";
        setTestWhatsappResult({ ok: true, message: msg });
        toast.success(msg);
      }
      await refreshSettings();
    } catch (err) {
      const msg = sanitizeClientErrorMessage(
        err,
        "Unable to send test WhatsApp message right now."
      );
      setTestWhatsappResult({ ok: false, message: msg });
      toast.error(msg);
    } finally {
      setTestingWhatsapp(false);
    }
  };

  if (loading || !appSettings) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-32 rounded-2xl" />
        <Skeleton className="h-44 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  const showError = (field: keyof SettingsValidationErrors, alwaysWhenNonEmpty = false) => {
    const err = fieldErrors[field];
    if (!err) return null;
    if (!touchedSubmit && !alwaysWhenNonEmpty) return null;
    return (
      <p role="alert" className="text-[11px] font-medium text-red-600">
        {err}
      </p>
    );
  };

  return (
    <div className="space-y-6 max-w-5xl pb-12">
      <form onSubmit={handleSave} noValidate className="space-y-6">
      {/* Sticky Header & Save Action */}
      <div className="sticky top-0 z-20 -mx-2 rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur-md">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900">Portal Settings</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Manage distributor details, storefront rules, buyer grades, and alert channels.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            {hasUnsavedChanges && (
              <Badge
                variant="outline"
                className="border-amber-300 bg-amber-50 text-amber-800 gap-1 py-1"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                Unsaved changes
              </Badge>
            )}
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
              Save All Settings
            </Button>
          </div>
        </div>
      </div>

      {/* Missing Details Checklist */}
      {missingDetails.length > 0 ? (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 space-y-2">
          <div className="flex items-center gap-2 text-sm font-bold text-amber-900">
            <ClipboardList className="h-4 w-4 text-amber-700 shrink-0" />
            Missing details ({missingDetails.length} remaining)
          </div>
          <p className="text-xs text-amber-800">
            The public storefront shows amber placeholder notices until these business fields are
            saved:
          </p>
          <div className="flex flex-wrap gap-1.5 pt-1">
            {missingDetails.map((item) => (
              <Badge
                key={item.key}
                variant="outline"
                className="border-amber-300 bg-white text-amber-900 text-[11px]"
              >
                {item.label}
              </Badge>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs font-semibold text-emerald-800">
          <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          All business details are filled — public placeholders are hidden automatically.
        </div>
      )}

      {/* Card 1: Business details */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-teal-600" />
            Business Details
          </CardTitle>
          <CardDescription>
            Shown in the footer, home trust strip, About page, Contact desk, and printed order
            sheets.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="shop_name">Distributor Shop Name *</Label>
            <Input
              id="shop_name"
              value={appSettings.shop_name}
              onChange={(e) => setAppSettings({ ...appSettings, shop_name: e.target.value })}
              required
            />
            {showError("shop_name")}
          </div>

          <div className="space-y-1">
            <Label htmlFor="shop_dlno">Drug Licence Number (20B / 21B) *</Label>
            <Input
              id="shop_dlno"
              value={appSettings.shop_dlno || ""}
              onChange={(e) => setAppSettings({ ...appSettings, shop_dlno: e.target.value })}
              placeholder="e.g. MH-MZ2-20B-XXXXXX / 21B-XXXXXX"
            />
            {showError("shop_dlno")}
          </div>

          <div className="space-y-1">
            <Label htmlFor="shop_gstin">Shop GSTIN</Label>
            <Input
              id="shop_gstin"
              value={appSettings.shop_gstin || ""}
              onChange={(e) =>
                setAppSettings({ ...appSettings, shop_gstin: e.target.value.toUpperCase() })
              }
              placeholder="15-character GSTIN (e.g. 27ABCDE1234F1Z5)"
              maxLength={15}
            />
            {showError("shop_gstin", Boolean(appSettings.shop_gstin?.trim()))}
          </div>

          <div className="space-y-1">
            <Label htmlFor="shop_phone">Shop Phone (10-digit mobile)</Label>
            <Input
              id="shop_phone"
              value={appSettings.shop_phone || ""}
              onChange={(e) => setAppSettings({ ...appSettings, shop_phone: e.target.value })}
              placeholder="+91 98XXXXXXXX"
            />
            {showError("shop_phone", Boolean(appSettings.shop_phone?.trim()))}
          </div>

          <div className="space-y-1">
            <Label htmlFor="shop_whatsapp">Buyer Support WhatsApp (10-digit mobile)</Label>
            <Input
              id="shop_whatsapp"
              value={appSettings.shop_whatsapp || ""}
              onChange={(e) => setAppSettings({ ...appSettings, shop_whatsapp: e.target.value })}
              placeholder="+91 98XXXXXXXX"
            />
            {showError("shop_whatsapp", Boolean(appSettings.shop_whatsapp?.trim()))}
          </div>

          <div className="space-y-1">
            <Label htmlFor="dispatch_cutoff">Same-Day Dispatch Cut-off</Label>
            <Input
              id="dispatch_cutoff"
              value={appSettings.dispatch_cutoff || ""}
              onChange={(e) => setAppSettings({ ...appSettings, dispatch_cutoff: e.target.value })}
              placeholder="e.g. Orders before 4:00 PM dispatched same day"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="shop_address">Shop Address</Label>
            <Input
              id="shop_address"
              value={appSettings.shop_address || ""}
              onChange={(e) => setAppSettings({ ...appSettings, shop_address: e.target.value })}
              placeholder="Shop/Gala number, street, landmark, city, pincode"
            />
          </div>

          <div className="sm:col-span-2 space-y-1">
            <Label htmlFor="delivery_areas">Delivery Areas Covered</Label>
            <Input
              id="delivery_areas"
              value={appSettings.delivery_areas || ""}
              onChange={(e) => setAppSettings({ ...appSettings, delivery_areas: e.target.value })}
              placeholder="e.g. Kalyan, Dombivli, Ulhasnagar, Ambernath, Badlapur, Thane"
            />
          </div>
        </CardContent>
      </Card>

      {/* Card 2: Storefront */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-teal-600" />
            Storefront
          </CardTitle>
          <CardDescription>
            Control rate visibility on the buyer storefront and published wholesale return norms.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between rounded-xl border p-3.5">
            <div>
              <p className="text-sm font-bold text-slate-900">Show Rates to Verified Buyers</p>
              <p className="text-xs text-slate-500">
                When OFF, product rates and order totals stay hidden (&quot;Rate on
                confirmation&quot;). Unverified visitors always see MRP only.
              </p>
            </div>
            <Switch
              checked={appSettings.show_rates}
              onCheckedChange={(v) => setAppSettings({ ...appSettings, show_rates: v })}
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="return_policy_text">
              Batch &amp; Expiry Return Norms (shown on Refund Policy &amp; Terms)
            </Label>
            <Textarea
              id="return_policy_text"
              rows={4}
              value={appSettings.return_policy_text || ""}
              onChange={(e) =>
                setAppSettings({ ...appSettings, return_policy_text: e.target.value })
              }
              placeholder="Enter wholesale return, expiry, damaged-batch and credit-note rules for chemists and hospitals."
            />
          </div>
        </CardContent>
      </Card>

      {/* Card 3: Ordering rules */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldAlert className="h-4 w-4 text-teal-600" />
            Ordering Rules
          </CardTitle>
          <CardDescription>
            Verification requirements before buyers can unlock trade rates or submit order requests.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between rounded-xl border p-3.5">
            <div>
              <p className="text-sm font-bold text-slate-900">
                Require Last-4 Phone Verification
              </p>
              <p className="text-xs text-slate-500">
                When ON, buyers verify the last 4 digits of their registered mobile (5 failed
                attempts = 15 min lock).
              </p>
            </div>
            <Switch
              checked={appSettings.require_phone_verification}
              onCheckedChange={(v) =>
                setAppSettings({ ...appSettings, require_phone_verification: v })
              }
            />
          </div>
        </CardContent>
      </Card>

      {/* Card 4: Buyer grades */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Buyer Grades (A–F Internal Rules)</CardTitle>
          <CardDescription>
            Never exposed to buyers. Orders above max value or marked &quot;Requires Approval&quot;
            become Pending Approval; Blocked buyers are asked to contact the distributor.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 text-left border-b">
              <tr>
                <th className="p-2.5">Grade</th>
                <th className="p-2.5">Max Order Value (₹, blank = unlimited)</th>
                <th className="p-2.5">Requires Approval</th>
                <th className="p-2.5">Blocked</th>
                <th className="p-2.5">Internal Description</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {gradeSettings.map((g, idx) => (
                <tr key={g.grade}>
                  <td className="p-2.5">
                    <GradeBadge grade={g.grade} />
                  </td>
                  <td className="p-2.5">
                    <Input
                      type="number"
                      min={0}
                      placeholder="Unlimited"
                      value={g.max_order_value === null ? "" : String(g.max_order_value)}
                      onChange={(e) => {
                        const val = e.target.value === "" ? null : Number(e.target.value);
                        setGradeSettings((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, max_order_value: val } : row
                          )
                        );
                      }}
                      className="h-8 w-36 text-xs"
                    />
                  </td>
                  <td className="p-2.5">
                    <Switch
                      checked={g.requires_approval}
                      onCheckedChange={(v) =>
                        setGradeSettings((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, requires_approval: v } : row
                          )
                        )
                      }
                    />
                  </td>
                  <td className="p-2.5">
                    <Switch
                      checked={g.blocked}
                      onCheckedChange={(v) =>
                        setGradeSettings((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, blocked: v } : row))
                        )
                      }
                    />
                  </td>
                  <td className="p-2.5">
                    <Input
                      value={g.description || ""}
                      onChange={(e) =>
                        setGradeSettings((prev) =>
                          prev.map((row, i) =>
                            i === idx ? { ...row, description: e.target.value } : row
                          )
                        )
                      }
                      className="h-8 text-xs"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {/* Card 5: Notifications */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Bell className="h-4 w-4 text-teal-600" />
            WhatsApp Notifications
          </CardTitle>
          <CardDescription>
            Order alerts go directly via WhatsApp (SMTP email alerts are disabled). Buyers can also
            send orders directly on WhatsApp after checkout.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {demoStatus.demoMode && (
            <div className="rounded-xl border border-amber-300 bg-amber-50/90 p-3.5 text-xs text-amber-950 space-y-1.5">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-amber-700 shrink-0" />
                Active Demo Mode Destination (masked)
              </p>
              <p className="text-amber-900">
                All order, approval, callback, and registration alerts go only to the demo WhatsApp
                contact. Buyer outbound messages are disabled in demo mode.
              </p>
              <div className="flex flex-wrap gap-4 pt-1 font-mono text-[11px]">
                <span>
                  Demo WhatsApp:{" "}
                  <strong>{demoStatus.maskedDemoWhatsapp || "Not configured"}</strong>
                </span>
              </div>
            </div>
          )}

          {/* Channel Configuration Status */}
          <div className="flex items-center justify-between rounded-xl border bg-slate-50/70 px-3.5 py-2.5 text-xs">
            <span className="flex items-center gap-2 font-semibold text-slate-800">
              <MessageSquare className="h-4 w-4 text-teal-600" />
              WhatsApp Cloud API:{" "}
              {notificationStatus.whatsappConfigured
                ? "configured (auto-send active)"
                : "direct wa.me link active (Cloud API optional)"}
            </span>
            <Badge
              variant="outline"
              className={
                notificationStatus.whatsappConfigured
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                  : "border-teal-200 bg-teal-50 text-teal-800"
              }
            >
              {notificationStatus.whatsappConfigured ? "Cloud API Ready" : "wa.me Ready"}
            </Badge>
          </div>

          {/* Owner Alert WhatsApp Override */}
          <div className="space-y-1.5 max-w-md">
            <Label htmlFor="admin_whatsapp">Owner WhatsApp Number (override)</Label>
            <Input
              id="admin_whatsapp"
              value={appSettings.admin_whatsapp || ""}
              onChange={(e) =>
                setAppSettings({ ...appSettings, admin_whatsapp: e.target.value })
              }
              placeholder="Default: +91 9372035310 if left blank"
            />
            <p className="text-[11px] text-slate-500">
              Active owner WhatsApp target:{" "}
              <span className="font-mono font-semibold text-slate-700">
                {notificationStatus.maskedAdminWhatsapp || "+91*****5310"}
              </span>
            </p>
            {showError("admin_whatsapp", Boolean(appSettings.admin_whatsapp?.trim()))}
          </div>

          {/* Test WhatsApp Notification Button */}
          <div className="flex flex-col gap-3 rounded-xl border bg-slate-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-col gap-1">
              {notificationStatus.whatsappConfigured ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendTestWhatsapp}
                  disabled={testingWhatsapp}
                  className="min-h-[44px] bg-white w-fit"
                >
                  {testingWhatsapp ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                  ) : (
                    <MessageSquare className="h-4 w-4 text-emerald-600 mr-1.5" />
                  )}
                  Send test WhatsApp (Cloud API)
                </Button>
              ) : (
                <>
                  <Button
                    asChild
                    type="button"
                    variant="outline"
                    className="min-h-[44px] bg-white w-fit"
                  >
                    <a
                      href="/api/admin/notifications/whatsapp-link?test=1"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <MessageSquare className="h-4 w-4 text-emerald-600 mr-1.5" />
                      Send test WhatsApp to Owner
                    </a>
                  </Button>
                  <span className="text-[11px] text-slate-500">
                    Opens a prefilled self/order message on WhatsApp to{" "}
                    <span className="font-mono font-semibold">
                      {demoStatus.demoMode
                        ? demoStatus.maskedDemoWhatsapp || "+91*****5310"
                        : notificationStatus.maskedAdminWhatsapp || "+91*****5310"}
                    </span>
                    .
                  </span>
                </>
              )}
            </div>
          </div>

          {testWhatsappResult && (
            <div
              role="status"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                testWhatsappResult.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {testWhatsappResult.message}
            </div>
          )}

          {/* Last 10 Notifications Table */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Last 10 Notifications
            </h3>
            {recentNotifications.length === 0 ? (
              <p className="rounded-xl border border-dashed p-4 text-center text-xs text-slate-500">
                No notifications logged yet.
              </p>
            ) : (
              <div className="overflow-x-auto rounded-xl border">
                <table className="w-full text-xs">
                  <thead className="border-b bg-slate-50 text-left text-slate-600">
                    <tr>
                      <th className="p-2.5">Time</th>
                      <th className="p-2.5">Order Number</th>
                      <th className="p-2.5">Channel</th>
                      <th className="p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {recentNotifications.map((row) => (
                      <tr key={row.id}>
                        <td className="p-2.5 whitespace-nowrap text-slate-600">
                          {formatDateTime(row.created_at)}
                        </td>
                        <td className="p-2.5 font-mono font-semibold text-slate-900">
                          {row.order_id || "Test / System"}
                        </td>
                        <td className="p-2.5 uppercase text-slate-700">{row.channel}</td>
                        <td className="p-2.5">
                          <Badge
                            variant="outline"
                            className={
                              row.status === "sent"
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                : row.status === "failed"
                                  ? "border-red-200 bg-red-50 text-red-700"
                                  : "border-slate-200 bg-slate-50 text-slate-600"
                            }
                          >
                            {row.status}
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </form>
      <ChangePasswordCard />
    </div>
  );
}

function getPasswordStrengthHint(pw: string): {
  label: string;
  colorClass: string;
  hint: string;
} {
  if (!pw) {
    return {
      label: "Empty",
      colorClass: "text-slate-500",
      hint: "Minimum 12 characters required. Mix uppercase, lowercase, numbers, and symbols.",
    };
  }
  if (pw.length < 12) {
    return {
      label: "Too short",
      colorClass: "text-red-600",
      hint: `${12 - pw.length} more character(s) needed (minimum 12).`,
    };
  }
  let score = 0;
  if (/[a-z]/.test(pw)) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^a-zA-Z0-9]/.test(pw)) score++;
  if (pw.length >= 16) score++;

  if (score >= 4) {
    return {
      label: "Strong",
      colorClass: "text-emerald-700",
      hint: "Strong password (12+ chars with mixed character types).",
    };
  }
  if (score >= 3) {
    return {
      label: "Fair",
      colorClass: "text-amber-700",
      hint: "Add a symbol or extra length to make it stronger.",
    };
  }
  return {
    label: "Weak",
    colorClass: "text-red-600",
    hint: "Avoid simple words; mix uppercase, lowercase, numbers, and symbols.",
  };
}

function ChangePasswordCard() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const strength = getPasswordStrengthHint(newPassword);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    if (newPassword.length < 12) {
      const msg = "New password must be at least 12 characters long.";
      setStatusMsg({ ok: false, text: msg });
      toast.error(msg);
      return;
    }
    if (newPassword !== confirmPassword) {
      const msg = "New password and confirmation do not match.";
      setStatusMsg({ ok: false, text: msg });
      toast.error(msg);
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          currentPassword,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = sanitizeClientErrorMessage(
          data.error,
          "Unable to update password right now."
        );
        setStatusMsg({ ok: false, text: msg });
        toast.error(msg);
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      const msg = data.signedOutOthers
        ? "Password updated. All other admin sessions have been signed out."
        : "Password updated successfully.";
      setStatusMsg({ ok: true, text: msg });
      toast.success(msg);
    } catch {
      const msg = "Network error while changing password.";
      setStatusMsg({ ok: false, text: msg });
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRound className="h-4 w-4 text-teal-600" />
          Change Password
        </CardTitle>
        <CardDescription>
          Update the owner/staff login password (minimum 12 characters) and sign out any other active
          sessions.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleChangePassword} className="space-y-4 max-w-lg">
          <div className="space-y-1">
            <Label htmlFor="current-admin-password">Current Password</Label>
            <Input
              id="current-admin-password"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
          </div>

          <div className="space-y-1">
            <Label htmlFor="new-admin-password">New Password (min 12 characters)</Label>
            <Input
              id="new-admin-password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
            />
            <p className="text-[11px] text-slate-600">
              Strength:{" "}
              <span className={`font-bold ${strength.colorClass}`}>{strength.label}</span> —{" "}
              {strength.hint}
            </p>
          </div>

          <div className="space-y-1">
            <Label htmlFor="confirm-admin-password">Confirm New Password</Label>
            <Input
              id="confirm-admin-password"
              type="password"
              autoComplete="new-password"
              minLength={12}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
            />
          </div>

          {statusMsg && (
            <div
              role="status"
              className={`rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
                statusMsg.ok
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                  : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              {statusMsg.text}
            </div>
          )}

          <Button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] bg-teal-600 hover:bg-teal-700 font-bold"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
            Update Password
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
