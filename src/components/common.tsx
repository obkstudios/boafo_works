import type { ReactNode } from "react";
import { Loader2, ShieldCheck, Award, Star, AlertTriangle, Sparkle, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { BOOKING_STATUS, REQUEST_STATUS, TONE_CLASSES } from "@/lib/status";
import type { BookingStatus, RequestStatus, TrustBadge } from "@/lib/types";

const DOT: Record<string, string> = {
  teal: "bg-teal", navy: "bg-navy", amber: "bg-amber", red: "bg-danger", grey: "bg-slate-400", green: "bg-emerald-600",
};

export function StatusPill({ status, kind = "booking", className }: { status: string; kind?: "booking" | "request"; className?: string }) {
  const meta = kind === "booking" ? BOOKING_STATUS[status as BookingStatus] : REQUEST_STATUS[status as RequestStatus];
  const tone = meta?.tone ?? "grey";
  return (
    <span className={cn("chip border", TONE_CLASSES[tone], className)}>
      <span className={cn("h-1.5 w-1.5 rounded-full", DOT[tone])} aria-hidden />
      {meta?.label ?? status}
    </span>
  );
}

export function Pill({ tone = "grey", children }: { tone?: keyof typeof TONE_CLASSES; children: ReactNode }) {
  return <span className={cn("chip border", TONE_CLASSES[tone])}>{children}</span>;
}

export function TrustBadgePill({ badge }: { badge: TrustBadge }) {
  if (badge === "certified")
    return (
      <span className="chip bg-teal-50 text-teal-700">
        <Award className="h-3.5 w-3.5" aria-hidden />Certified
      </span>
    );
  if (badge === "standard")
    return (
      <span className="chip bg-navy-50 text-navy">
        <ShieldCheck className="h-3.5 w-3.5" aria-hidden />Verified
      </span>
    );
  return null;
}

export function Rating({ avg, count }: { avg: number | null; count: number }) {
  if (!avg || count === 0)
    return <span className="chip bg-amber-50 text-amber-700"><Sparkle className="h-3.5 w-3.5" aria-hidden />New</span>;
  return (
    <span className="inline-flex items-center gap-1 text-sm font-semibold text-navy">
      <Star className="h-4 w-4 fill-amber text-amber" aria-hidden />
      {Number(avg).toFixed(1)} <span className="font-normal text-muted-foreground">({count})</span>
    </span>
  );
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-muted-foreground" role="status">
      <Loader2 className="h-5 w-5 animate-spin text-teal" aria-hidden /> {label}…
    </div>
  );
}

export function FullPageSpinner() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-surface">
      <div className="kente w-24 rounded-full" aria-hidden />
      <Spinner />
    </div>
  );
}

export function EmptyState({ icon: Icon, title, text, action }: { icon: LucideIcon; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-white px-6 py-10 text-center shadow-soft">
      <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-navy-50">
        <Icon className="h-5 w-5 text-navy" aria-hidden />
      </div>
      <p className="font-semibold text-ink">{title}</p>
      {text && <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">{text}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700" role="alert">
      <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
      <div className="flex-1">
        <p>{message}</p>
        {onRetry && <button onClick={onRetry} className="mt-1 min-h-tap font-semibold underline">Try again</button>}
      </div>
    </div>
  );
}

export function Field({ label, htmlFor, error, hint, children, optional }: {
  label: string; htmlFor: string; error?: string | null; hint?: string; children: ReactNode; optional?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-medium text-ink">
        {label} {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </label>
      {children}
      {error ? (
        <p id={`${htmlFor}-error`} className="flex items-center gap-1.5 text-sm text-danger" role="alert">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden />{error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

export function ComingSoon({ label }: { label: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white py-1 pl-3 pr-1 text-xs text-navy/80 shadow-soft">
      {label}
      <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted-foreground">Coming soon</span>
    </span>
  );
}

export function PageTitle({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="mb-5 flex items-start justify-between gap-3">
      <div>
        <h1 className="text-[1.6rem] leading-tight">{title}</h1>
        {subtitle && <p className="mt-1 max-w-prose text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Avatar({ name, size = "md", ring = false }: { name: string; size?: "sm" | "md" | "lg"; ring?: boolean }) {
  const sizes = { sm: "h-10 w-10 text-[13px]", md: "h-12 w-12 text-[15px]", lg: "h-16 w-16 text-xl" };
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("");
  return (
    <div className={cn("flex shrink-0 items-center justify-center rounded-full bg-navy-50 font-semibold tracking-tight text-navy",
      sizes[size], ring && "ring-4 ring-white")} aria-hidden>
      {initials}
    </div>
  );
}

/** Small labelled figure used in stat rows */
export function Stat({ icon: Icon, label, value, className }: { icon: LucideIcon; label: string; value: ReactNode; className?: string }) {
  return (
    <div className={cn("px-3 first:pl-0", className)}>
      <p className="flex items-center gap-1 whitespace-nowrap text-xs text-muted-foreground"><Icon className="h-3.5 w-3.5" aria-hidden />{label}</p>
      <p className="mt-0.5 text-[15px] font-semibold tabular text-ink">{value}</p>
    </div>
  );
}
