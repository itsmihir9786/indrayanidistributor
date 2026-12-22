"use client";

import {
  Activity,
  Baby,
  Cross,
  HeartHandshake,
  Leaf,
  Pill,
  ShieldPlus,
  Sparkles,
} from "lucide-react";

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Pill,
  Sparkles,
  Baby,
  HeartHandshake,
  Activity,
  Cross,
  Leaf,
  ShieldPlus,
  "medicines-otc": Pill,
  "vitamins-supplements": Sparkles,
  "baby-care": Baby,
  "personal-care": HeartHandshake,
  "health-devices": Activity,
  "first-aid": Cross,
  ayurveda: Leaf,
  "elderly-care": ShieldPlus,
};

export function CategoryIcon({
  name,
  className = "h-6 w-6",
}: {
  name: string;
  className?: string;
}) {
  const Icon = ICON_MAP[name] || Pill;
  return <Icon className={className} />;
}
