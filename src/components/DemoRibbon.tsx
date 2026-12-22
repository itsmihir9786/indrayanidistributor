"use client";

// Remove this component (and its import in src/app/layout.tsx) before going live in production.
export function DemoRibbon() {
  return (
    <div
      className="no-print pointer-events-none fixed left-0 top-0 z-[60] overflow-hidden h-24 w-24 select-none"
      aria-hidden="true"
    >
      <div className="absolute -left-8 top-4 w-32 -rotate-45 bg-orange-500/95 py-0.5 text-center text-[10px] font-extrabold uppercase tracking-wider text-white shadow-md">
        Demo Mode
      </div>
    </div>
  );
}
