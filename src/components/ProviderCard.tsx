import type { ReactNode } from "react";
import { MapPin, Briefcase, CheckCircle2, Star } from "lucide-react";
import type { ProviderPublic } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Avatar, Rating, Stat, TrustBadgePill } from "./common";

export function ProviderCard({ provider, distanceKm, action, footer, highlight = false, rank }: {
  provider: ProviderPublic; distanceKm?: number | null; action?: ReactNode; footer?: ReactNode; highlight?: boolean; rank?: number;
}) {
  return (
    <div className={cn("relative overflow-hidden rounded-3xl bg-white p-5 shadow-soft transition-shadow",
      highlight ? "shadow-[0_0_0_1.5px_#2A6F6F]" : "")}>
      {rank === 1 && (
        <span className="absolute right-4 top-4 chip bg-amber-50 text-amber-700">Best match</span>
      )}
      <div className="flex gap-3.5">
        <Avatar name={provider.full_name} />
        <div className="min-w-0 flex-1 pt-0.5">
          <p className={cn("truncate text-base font-semibold leading-tight text-ink", rank === 1 && "pr-24")}>{provider.full_name}</p>
          {provider.business_name && <p className="truncate text-sm text-muted-foreground">{provider.business_name}</p>}
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <TrustBadgePill badge={provider.trust_badge} />
            <Rating avg={provider.rating_avg} count={provider.rating_count} />
          </div>
        </div>
      </div>
      <dl className="mt-4 grid grid-cols-3 divide-x divide-line border-t border-line pt-3">
        <Stat icon={CheckCircle2} label="Jobs" value={provider.completed_jobs} />
        <Stat icon={Briefcase} label="Experience" value={`${provider.years_experience ?? 0} yrs`} />
        {distanceKm != null
          ? <Stat icon={MapPin} label="Distance" value={`${Number(distanceKm).toFixed(1)} km`} />
          : <Stat icon={Star} label="Reviews" value={provider.rating_count} />}
      </dl>
      {action && <div className="mt-4">{action}</div>}
      {footer}
    </div>
  );
}
