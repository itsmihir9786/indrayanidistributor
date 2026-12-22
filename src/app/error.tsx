"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sanitizeClientErrorMessage } from "@/lib/security/safe-error";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const friendlyMessage = sanitizeClientErrorMessage(
    error?.message,
    "An unexpected error occurred while loading this page."
  );

  return (
    <div className="mx-auto flex max-w-md flex-col items-center justify-center px-4 py-20 text-center space-y-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
        <AlertTriangle className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-extrabold text-slate-900">Something went wrong</h1>
        <p className="text-xs text-slate-600">{friendlyMessage}</p>
      </div>
      <Button type="button" onClick={reset} className="min-h-[44px] bg-teal-600 hover:bg-teal-700">
        <RefreshCw className="h-4 w-4 mr-1.5" />
        Try Again
      </Button>
    </div>
  );
}
