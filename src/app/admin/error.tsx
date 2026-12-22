"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";

export default function AdminError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const friendlyMessage = sanitizeClientErrorMessage(
    error?.message,
    "Unable to load admin view right now."
  );

  return (
    <div className="flex flex-col items-center justify-center py-20 text-center space-y-4">
      <AlertTriangle className="h-10 w-10 text-red-600" />
      <div>
        <h1 className="text-lg font-bold text-slate-900">Admin Console Error</h1>
        <p className="text-xs text-slate-500 mt-1">{friendlyMessage}</p>
      </div>
      <Button type="button" variant="outline" onClick={reset} className="min-h-[44px]">
        <RefreshCw className="h-4 w-4 mr-1.5" />
        Retry
      </Button>
    </div>
  );
}
