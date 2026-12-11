import { Link } from "react-router-dom";
import { MessageCircle, ChevronRight } from "lucide-react";
import { rpc } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useAsync } from "@/hooks/useAsync";
import { useRealtime } from "@/hooks/useRealtime";
import type { BookingStatus } from "@/lib/types";
import { Avatar, EmptyState, ErrorBox, PageTitle, Spinner, StatusPill } from "@/components/common";
import { timeAgo } from "@/lib/utils";

interface Conversation {
  booking_id: string; status: BookingStatus; created_at: string; category: string; other_name: string;
  last_message: string | null; last_at: string | null; last_from_me: boolean | null;
}

export default function Conversations() {
  const { profile } = useAuth();
  const base = profile?.role === "provider" ? "/pro/jobs" : "/app/bookings";
  const { data, error, loading, reload } = useAsync(() => rpc<Conversation[]>("my_conversations"), []);
  useRealtime(profile ? `convos-${profile.id}` : null, [{ table: "messages", event: "INSERT" }], reload);

  return (
    <div>
      <PageTitle title="Messages" subtitle="Chat is available once a job is booked. Phone numbers stay private." />
      {loading ? <Spinner /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? (
        <EmptyState icon={MessageCircle} title="No conversations yet" text="When a booking is made, you can message the other person here." />
      ) : (
        <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-4 lg:space-y-0">
          {data.map((c) => (
            <li key={c.booking_id}>
              <Link to={`${base}/${c.booking_id}?tab=messages`} className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-soft">
                <Avatar name={c.other_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-semibold">{c.other_name}</p>
                    {c.last_at && <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(c.last_at)}</span>}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {c.last_message ? `${c.last_from_me ? "You: " : ""}${c.last_message}` : `${c.category} · no messages yet`}
                  </p>
                  <StatusPill status={c.status} className="mt-1" />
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
