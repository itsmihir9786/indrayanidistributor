import {
  Accessibility,
  Activity,
  Bandage,
  Droplets,
  FlaskConical,
  Hand,
  HeartPulse,
  Package,
  Pill,
  Scissors,
  ShieldPlus,
  Sparkles,
  SprayCan,
  Stethoscope,
  Syringe,
  Tablets,
  TestTube,
} from "lucide-react";
import type { CategoryMeta } from "@/lib/categories/constants";

export function CategoryIcon({
  iconKey,
  className = "h-5 w-5",
}: {
  iconKey: CategoryMeta["iconKey"];
  className?: string;
}) {
  switch (iconKey) {
    case "loose_tablet":
      return <Tablets className={className} />;
    case "tablet":
      return <Pill className={className} />;
    case "syrup":
      return <FlaskConical className={className} />;
    case "injection_2ml":
      return <TestTube className={className} />;
    case "injection_30ml":
      return <Syringe className={className} />;
    case "iv_100ml":
      return <Droplets className={className} />;
    case "injection_antibiotics":
      return <ShieldPlus className={className} />;
    case "syringes":
      return <Syringe className={className} />;
    case "needles":
      return <Activity className={className} />;
    case "gloves":
      return <Hand className={className} />;
    case "diaper":
      return <Package className={className} />;
    case "rehab":
      return <Accessibility className={className} />;
    case "cream":
      return <Sparkles className={className} />;
    case "salines":
      return <HeartPulse className={className} />;
    case "spray":
      return <SprayCan className={className} />;
    case "surgical":
      return <Stethoscope className={className} />;
    case "dressing":
      return <Bandage className={className} />;
    case "sutures":
      return <Scissors className={className} />;
    default:
      return <Package className={className} />;
  }
}
