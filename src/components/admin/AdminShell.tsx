"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ExternalLink,
  ImagePlus,
  LayoutDashboard,
  Loader2,
  LogOut,
  MessageCircle,
  Package,
  Settings,
  ShoppingBag,
  Tags,
  Upload,
  Users,
  Volume2,
} from "lucide-react";
import { toast } from "sonner";
import { getSupabaseBrowserClient } from "@/lib/supabase/browser";
import { playOrderNotificationSound } from "@/lib/sound";
import { cn, formatINR } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

const NAV_ITEMS = [
  { href: "/admin", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/admin/orders", label: "Orders", icon: ShoppingBag },
  { href: "/admin/products", label: "Products", icon: Package },
  { href: "/admin/products/import-images", label: "Import Images", icon: ImagePlus },
  { href: "/admin/categories", label: "Category Rules", icon: Tags },
  { href: "/admin/buyers", label: "Buyers & Grades", icon: Users },
  { href: "/admin/import", label: "Import Data", icon: Upload },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [actionCount, setActionCount] = useState(0);

  const [useEmailLogin, setUseEmailLogin] = useState(false);
  const [emailInput, setEmailInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const checkSession = useCallback(async () => {
    setCheckingAuth(true);
    try {
      const res = await fetch("/api/admin/me");
      if (res.ok) {
        setIsAuthenticated(true);
        const dashRes = await fetch("/api/admin/dashboard");
        if (dashRes.ok) {
          const dash = await dashRes.json();
          setActionCount(
            (dash.counts?.newOrders || 0) + (dash.counts?.pendingApproval || 0)
          );
        }
      } else {
        setIsAuthenticated(false);
      }
    } catch {
      setIsAuthenticated(false);
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  // Live Supabase Realtime alert for new orders & failed notifications
  useEffect(() => {
    if (!isAuthenticated) return;
    let channel: ReturnType<ReturnType<typeof getSupabaseBrowserClient>["channel"]> | null = null;
    try {
      const supabase = getSupabaseBrowserClient();
      channel = supabase
        .channel("admin-live-alerts")
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "orders" },
          (payload: { new: Record<string, unknown> }) => {
            const newOrder = payload.new as {
              id?: string;
              status?: string;
              total_estimate?: number;
            };
            playOrderNotificationSound();
            setActionCount((prev) => prev + 1);
            const orderId = String(newOrder.id || "");
            const est = Number(newOrder.total_estimate || 0);
            const summaryText = `Est. ${formatINR(est)} · Status: ${String(
              newOrder.status || "new"
            ).replace("_", " ")}`;

            const showToast = (waHref: string | null) => {
              toast.success(`New Order ${orderId} Received`, {
                description: waHref ? (
                  <div className="mt-1 space-y-2">
                    <p>{summaryText}</p>
                    <a
                      href={waHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Send on WhatsApp
                    </a>
                  </div>
                ) : (
                  summaryText
                ),
                duration: 10000,
                action: orderId
                  ? {
                      label: "View Order",
                      onClick: () => {
                        window.location.href = `/admin/orders/${encodeURIComponent(orderId)}`;
                      },
                    }
                  : undefined,
              });
            };

            if (orderId) {
              fetch(`/api/admin/orders/${encodeURIComponent(orderId)}`)
                .then((r) => (r.ok ? r.json() : null))
                .then((detail) => {
                  const waHref =
                    detail?.ownerWhatsappUrl ||
                    detail?.demoWhatsappUrl ||
                    `/api/admin/notifications/whatsapp-link?orderId=${encodeURIComponent(orderId)}`;
                  showToast(waHref);
                })
                .catch(() => {
                  showToast(
                    `/api/admin/notifications/whatsapp-link?orderId=${encodeURIComponent(orderId)}`
                  );
                });
            } else {
              showToast(null);
            }
          }
        )
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "public", table: "notification_logs" },
          (payload: { new: Record<string, unknown> }) => {
            const log = payload.new as {
              status?: string;
              channel?: string;
              order_id?: string | null;
              error_message?: string | null;
            };
            if (log.status === "failed") {
              toast.error(`Notification failed (${String(log.channel || "").toUpperCase()})`, {
                description: log.error_message || `Order ${log.order_id || ""}`,
              });
            }
          }
        )
        .subscribe();
    } catch {
      // Ignore if Supabase browser env vars are not configured yet
    }

    return () => {
      if (channel) {
        try {
          getSupabaseBrowserClient().removeChannel(channel);
        } catch {
          // Ignore cleanup errors
        }
      }
    };
  }, [isAuthenticated]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          useEmailLogin
            ? {
                email: emailInput.trim(),
                password: passwordInput,
              }
            : {
                password: passwordInput,
              }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setAuthError(
          res.status === 429 || res.status === 503
            ? data.error || "Too many failed attempts. Please wait and try again."
            : useEmailLogin
              ? "Incorrect email or password"
              : "Incorrect password"
        );
        return;
      }

      setPasswordInput("");
      toast.success("Signed in successfully");
      await checkSession();
    } catch {
      setAuthError("Unable to sign in right now. Please try again.");
    } finally {
      setSigningIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/admin/logout", { method: "POST" });
      const supabase = getSupabaseBrowserClient();
      await supabase.auth.signOut();
    } catch {
      // Ignore cleanup errors
    }
    setIsAuthenticated(false);
    toast.info("Signed out");
  };

  if (checkingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm text-slate-500 gap-2">
        <Loader2 className="h-4 w-4 animate-spin text-teal-600" />
        Checking session...
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="relative z-10 flex min-h-screen items-center justify-center bg-gradient-to-br from-teal-900 via-teal-800 to-slate-900 px-4">
        <Card className="w-full max-w-md shadow-2xl">
          <CardHeader className="text-center">
            <div className="mx-auto mb-2 flex justify-center">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-header.webp"
                alt="Indrayani Distributors Logo"
                width={105}
                height={60}
                className="h-14 w-auto rounded-lg object-contain shadow-sm"
              />
            </div>
            <h1 className="text-2xl font-semibold leading-none tracking-tight">
              Owner / Staff Login
            </h1>
            <CardDescription>
              Sign in with your admin password. · एडमिन पासवर्ड दर्ज करें।
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleLogin} className="space-y-3.5">
              {useEmailLogin && (
                <div className="space-y-1.5">
                  <Label htmlFor="admin-email">Email</Label>
                  <Input
                    id="admin-email"
                    type="email"
                    value={emailInput}
                    onChange={(e) => setEmailInput(e.target.value)}
                    placeholder="Enter your email"
                    autoComplete="username"
                    required
                  />
                </div>
              )}
              <div className="space-y-1.5">
                <Label htmlFor="admin-pass">Admin Password · एडमिन पासवर्ड</Label>
                <Input
                  id="admin-pass"
                  type="password"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                  required
                />
              </div>

              {authError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">
                  {authError}
                </div>
              )}

              <Button
                type="submit"
                size="lg"
                disabled={signingIn}
                className="w-full min-h-[44px] bg-teal-600 hover:bg-teal-700"
              >
                {signingIn && <Loader2 className="h-4 w-4 animate-spin mr-1.5" />}
                Sign In as Admin
              </Button>
            </form>

            <div className="text-center">
              <button
                type="button"
                onClick={() => {
                  setUseEmailLogin((v) => !v);
                  setAuthError(null);
                }}
                className="text-xs font-medium text-slate-500 hover:text-teal-700 underline"
              >
                {useEmailLogin ? "Use shared admin password instead" : "Sign in with email & password instead"}
              </button>
            </div>

            <div className="text-center pt-1">
              <Link
                href="/"
                className="inline-flex min-h-[44px] items-center px-3 text-xs font-semibold text-slate-500 hover:text-teal-700"
              >
                ← Back to Buyer Ordering Portal
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="relative z-10 min-h-screen bg-slate-50/75 flex flex-col lg:flex-row">
      {/* Sidebar */}
      <aside className="no-print w-full lg:w-64 shrink-0 border-b lg:border-b-0 lg:border-r border-slate-200 bg-white/95 flex flex-col">
        <div className="flex h-16 items-center justify-between border-b border-slate-200 px-4">
          <Link href="/admin" className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-header.webp"
              alt="Indrayani Distributors Logo"
              width={60}
              height={34}
              className="h-8 w-auto rounded-md object-contain shadow-xs"
            />
            <div className="leading-tight">
              <span className="block text-sm font-extrabold text-slate-900">Admin Console</span>
              <span className="block text-[11px] font-medium text-teal-700">
                Indrayani Distributor
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex lg:flex-col gap-1 overflow-x-auto p-2 lg:p-3">
          {NAV_ITEMS.map((item) => {
            const bestHref = NAV_ITEMS.filter((n) =>
              n.exact ? pathname === n.href : pathname?.startsWith(n.href)
            ).sort((a, b) => b.href.length - a.href.length)[0]?.href;
            const active = bestHref === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-xs sm:text-sm font-semibold whitespace-nowrap transition",
                  active
                    ? "bg-teal-600 text-white shadow-sm"
                    : "text-slate-700 hover:bg-slate-100"
                )}
              >
                <span className="flex items-center gap-2.5">
                  <item.icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.href === "/admin/orders" && actionCount > 0 && (
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-extrabold",
                      active ? "bg-white text-teal-700" : "bg-teal-100 text-teal-800"
                    )}
                  >
                    {actionCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="hidden lg:block mt-auto border-t border-slate-100 p-4 space-y-2">
          <p className="truncate text-[11px] text-slate-500 px-1">
            Signed in: <strong>Owner / Staff</strong>
          </p>
          <Link
            href="/"
            target="_blank"
            className="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <span>Open Buyer Portal</span>
            <ExternalLink className="h-3.5 w-3.5 text-teal-600" />
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="no-print flex h-14 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-2 text-xs text-slate-600">
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-semibold">B2B Portal Admin</span>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                playOrderNotificationSound();
                toast.info("Alert chime tested!");
              }}
              className="text-xs"
            >
              <Volume2 className="h-3.5 w-3.5 text-teal-600 mr-1" />
              <span className="hidden sm:inline">Test Alert Sound</span>
            </Button>

            <Link
              href="/admin/orders"
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-50 px-3 py-1.5 text-xs font-bold text-teal-800 hover:bg-teal-100"
            >
              <Bell className="h-3.5 w-3.5" />
              <span>{actionCount} Action Needed</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="lg:hidden rounded-lg p-2 text-red-600 hover:bg-red-50"
              aria-label="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
