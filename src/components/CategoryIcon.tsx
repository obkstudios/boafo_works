import {
  Droplets, Zap, Sparkles, Refrigerator, Paintbrush, Hammer, Flower2, Wrench, Home, Plug, Fan, Shovel, type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

// A fixed set keeps the bundle small (no dynamic import of every icon)
const ICONS: Record<string, LucideIcon> = {
  droplets: Droplets, zap: Zap, sparkles: Sparkles, refrigerator: Refrigerator, paintbrush: Paintbrush,
  hammer: Hammer, "flower-2": Flower2, wrench: Wrench, home: Home, plug: Plug, fan: Fan, shovel: Shovel,
};
export const ICON_NAMES = Object.keys(ICONS);

/** Each trade gets its own tint so the category grid reads at a glance. */
const TONES: Record<string, { tile: string; icon: string; ring: string }> = {
  droplets: { tile: "", icon: "bg-sky-50 text-sky-700", ring: "" },
  zap: { tile: "", icon: "bg-amber-50 text-amber-700", ring: "" },
  sparkles: { tile: "", icon: "bg-teal-50 text-teal-700", ring: "" },
  refrigerator: { tile: "", icon: "bg-navy-50 text-navy", ring: "" },
  paintbrush: { tile: "", icon: "bg-danger-50 text-danger-700", ring: "" },
  hammer: { tile: "", icon: "bg-orange-50 text-orange-800", ring: "" },
  "flower-2": { tile: "", icon: "bg-emerald-50 text-emerald-700", ring: "" },
  wrench: { tile: "", icon: "bg-slate-100 text-slate-700", ring: "" },
};
const DEFAULT_TONE = TONES.wrench!;
export function categoryTone(icon: string) {
  return TONES[icon] ?? DEFAULT_TONE;
}

export function CategoryIcon({ name, className }: { name: string; className?: string }) {
  const Icon = ICONS[name] ?? Wrench;
  return <Icon className={className} aria-hidden />;
}

/** Icon in a coloured rounded badge, sized for lists and cards. */
export function CategoryBadge({ name, size = "md", className }: { name: string; size?: "sm" | "md" | "lg"; className?: string }) {
  const t = categoryTone(name);
  const s = { sm: "h-9 w-9 rounded-lg", md: "h-10 w-10 rounded-xl", lg: "h-12 w-12 rounded-xl" }[size];
  const i = { sm: "h-4 w-4", md: "h-[18px] w-[18px]", lg: "h-[22px] w-[22px]" }[size];
  return (
    <span className={cn("flex shrink-0 items-center justify-center", t.icon, s, className)}>
      <CategoryIcon name={name} className={i} />
    </span>
  );
}
