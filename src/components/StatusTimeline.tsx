import { Check, XCircle } from "lucide-react";
import { cn, formatDateTime } from "@/lib/utils";
import { TIMELINE_STEPS, BOOKING_STATUS } from "@/lib/status";
import type { BookingStatus } from "@/lib/types";

interface Props {
  status: BookingStatus;
  requestedAt: string;
  firstOfferAt: string | null;
  history: { status: BookingStatus; changed_at: string }[];
}

export function StatusTimeline({ status, requestedAt, firstOfferAt, history }: Props) {
  const latest = new Map<string, string>();
  for (const h of history) latest.set(h.status, h.changed_at);
  const alternate = status === "cancelled" || history.some((h) => h.status === "quote_declined");

  type Row = { key: string; label: string; at: string | null; state: "done" | "current" | "todo" | "bad" };
  let rows: Row[];

  if (!alternate) {
    const currentIdx = TIMELINE_STEPS.findIndex((s) => s.key === status);
    rows = TIMELINE_STEPS.map((s, i) => ({
      key: s.key,
      label: s.label,
      at: s.key === "requested" ? requestedAt : s.key === "offer_sent" ? firstOfferAt : latest.get(s.key) ?? null,
      state: i < currentIdx ? "done" : i === currentIdx ? "current" : "todo",
    }));
  } else {
    // Show what actually happened, in order
    const seen = new Set<string>();
    const ordered = [...history].reverse().filter((h) => (seen.has(h.status) ? false : (seen.add(h.status), true))).reverse();
    rows = [
      { key: "requested", label: "Requested", at: requestedAt, state: "done" },
      { key: "offer_sent", label: "Offer sent", at: firstOfferAt, state: "done" },
      ...ordered.map((h, i): Row => ({
        key: h.status,
        label: h.status === "cancelled" ? "Cancelled" : TIMELINE_STEPS.find((s) => s.key === h.status)?.label ?? BOOKING_STATUS[h.status].label,
        at: h.changed_at,
        state: h.status === "cancelled" || h.status === "quote_declined" ? "bad" : i === ordered.length - 1 ? "current" : "done",
      })),
    ];
  }

  return (
    <ol className="relative space-y-0" aria-label="Job progress">
      {rows.map((r, i) => (
        <li key={r.key} className="flex gap-3" aria-current={r.state === "current" ? "step" : undefined}>
          <div className="flex flex-col items-center">
            <span className={cn(
              "flex h-6 w-6 items-center justify-center rounded-full border-2 text-white",
              r.state === "done" && "border-teal bg-teal",
              r.state === "current" && "border-teal bg-white ring-4 ring-teal-50",
              r.state === "todo" && "border-slate-300 bg-white",
              r.state === "bad" && "border-danger bg-danger",
            )}>
              {r.state === "done" && <Check className="h-3.5 w-3.5" aria-hidden />}
              {r.state === "bad" && <XCircle className="h-3.5 w-3.5" aria-hidden />}
              {r.state === "current" && <span className="h-2 w-2 rounded-full bg-teal" />}
            </span>
            {i < rows.length - 1 && <span className={cn("w-0.5 flex-1 min-h-[18px]", r.state === "done" ? "bg-teal" : "bg-slate-200")} />}
          </div>
          <div className="pb-3">
            <p className={cn("text-sm", r.state === "todo" ? "text-slate-400" : "font-medium", r.state === "current" && "font-semibold text-teal-700", r.state === "bad" && "text-danger")}>
              {r.label}{r.state === "current" && <span className="sr-only"> (current step)</span>}
            </p>
            {r.at && r.state !== "todo" && <p className="text-xs text-muted-foreground">{formatDateTime(r.at)}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
