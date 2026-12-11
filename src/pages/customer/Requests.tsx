import { useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardList, ChevronRight } from "lucide-react";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { useRealtime } from "@/hooks/useRealtime";
import { useAuth } from "@/hooks/useAuth";
import type { BookingStatus, RequestStatus } from "@/lib/types";
import { ACTIVE_BOOKING } from "@/lib/status";
import { CategoryBadge } from "@/components/CategoryIcon";
import { EmptyState, ErrorBox, PageTitle, Spinner, StatusPill } from "@/components/common";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/utils";

export interface MyRequest {
  id: string; status: RequestStatus; created_at: string; description: string;
  category: { name: string; icon: string };
  booking: { id: string; status: BookingStatus; provider_name: string } | null;
}

/** A request still being matched (incl. after a provider cancelled) shows the request page; otherwise its booking. */
export function showsBooking(r: MyRequest) {
  return !!r.booking && !["open", "matching", "expired"].includes(r.status);
}

export function isActive(r: MyRequest) {
  if (r.status === "open" || r.status === "matching" || r.status === "expired") return true;
  return showsBooking(r) && ACTIVE_BOOKING.includes(r.booking!.status);
}

export default function Requests() {
  const { session } = useAuth();
  const [tab, setTab] = useState<"active" | "past">("active");
  const { data, error, loading, reload } = useAsync(() => rpc<MyRequest[]>("my_requests"), []);
  useRealtime(session ? `reqs-${session.user.id}` : null, [
    { table: "service_requests", filter: `customer_id=eq.${session?.user.id}` },
    { table: "bookings", filter: `customer_id=eq.${session?.user.id}` },
  ], reload);

  const list = (data ?? []).filter((r) => (tab === "active" ? isActive(r) : !isActive(r)));

  return (
    <div>
      <PageTitle title="Requests" />
      <div className="tabs mb-5 grid-cols-2 lg:max-w-sm" role="tablist">
        {(["active", "past"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className="tab">
            {t === "active" ? "Active" : "Past"}
          </button>
        ))}
      </div>
      {loading ? <Spinner /> : error ? <ErrorBox message={error} onRetry={reload} /> : list.length === 0 ? (
        <EmptyState icon={ClipboardList} title={tab === "active" ? "No active requests" : "No past requests yet"}
          text={tab === "active" ? "When you request a service, you can follow it here." : undefined}
          action={tab === "active" && <Button asChild><Link to="/app/new">Request a service</Link></Button>} />
      ) : (
        <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
          {list.map((r) => (
            <li key={r.id}>
              <Link to={showsBooking(r) ? `/app/bookings/${r.booking!.id}` : `/app/requests/${r.id}`}
                className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-soft">
                <CategoryBadge name={r.category.icon} />
                <div className="min-w-0 flex-1">
                  <p className="font-display font-semibold">{r.category.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{showsBooking(r) ? r.booking!.provider_name : r.description}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    {showsBooking(r) ? <StatusPill status={r.booking!.status} /> : <StatusPill status={r.status} kind="request" />}
                    <span className="text-xs text-muted-foreground">{formatDateTime(r.created_at)}</span>
                  </div>
                </div>
                <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
