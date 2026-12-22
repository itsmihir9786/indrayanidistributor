import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BuyerGrade } from "@/lib/supabase/types";

const GRADE_STYLES: Record<BuyerGrade, string> = {
  A: "border-emerald-300 bg-emerald-100 text-emerald-800",
  B: "border-teal-300 bg-teal-100 text-teal-800",
  C: "border-sky-300 bg-sky-100 text-sky-800",
  D: "border-amber-300 bg-amber-100 text-amber-900",
  E: "border-orange-300 bg-orange-100 text-orange-900",
  F: "border-red-300 bg-red-100 text-red-800",
};

export function GradeBadge({
  grade,
  className,
}: {
  grade: BuyerGrade | string | null | undefined;
  className?: string;
}) {
  if (!grade || !(grade in GRADE_STYLES)) {
    return (
      <Badge
        variant="outline"
        className={cn("border-slate-200 bg-slate-100 text-slate-600 text-[11px]", className)}
      >
        Ungraded
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className={cn("font-extrabold text-[11px]", GRADE_STYLES[grade as BuyerGrade], className)}
    >
      Grade {grade}
    </Badge>
  );
}
