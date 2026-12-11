import { useCallback, useState } from "react";
import { Navigate, useParams, Link } from "react-router-dom";
import { SearchX, Heart, Users, XCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { useRealtime } from "@/hooks/useRealtime";
import { useCountdown, mmss } from "@/hooks/useCountdown";
import type { Category, ProviderPublic, RequestStatus } from "@/lib/types";
import { cedi, cediRange, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProviderCard } from "@/components/ProviderCard";
import { CategoryBadge } from "@/components/CategoryIcon";
import { EmptyState, ErrorBox, Pill, Spinner, StatusPill } from "@/components/common";

interface Shortlist {
  request: {
    id: string; status: RequestStatus; description: string; area: string | null; created_at: string; match_round: number;
    callout_fee: number; estimate_min: number; estimate_max: number; category: Category;
  };
  booking_id: string | null;
  candidates: { provider: ProviderPublic; rank: number; distance_km: number; offer: { id: string; response: string; expires_at: string } | null }[];
  favourites: { provider: ProviderPublic; distance_km: number }[];
  pending_offer: { id: string; provider_id: string; provider_name: string; sent_at: string; expires_at: string } | null;
  server_now: string;
}

const RESPONSE_LABEL: Record<string, { label: string; tone: "red" | "grey" | "amber" | "green" }> = {
  declined: { label: "Declined", tone: "red" },
  timed_out: { label: "No response", tone: "grey" },
  withdrawn: { label: "Withdrawn", tone: "grey" },
  pending: { label: "Offer sent", tone: "amber" },
  accepted: { label: "Accepted", tone: "green" },
};

export default function RequestDetail() {
  const { id = "" } = useParams();
  const { data, error, loading, reload } = useAsync(() => rpc<Shortlist>("get_shortlist", { p_request: id }), [id]);
  const [choosing, setChoosing] = useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);

  useRealtime(`req-${id}`, [
    { table: "job_offers", filter: `request_id=eq.${id}` },
    { table: "service_requests", filter: `id=eq.${id}` },
    { table: "request_candidates", filter: `request_id=eq.${id}` },
    { table: "bookings", filter: `request_id=eq.${id}` },
  ], reload);

  // When the 5-minute window ends, move the offer on immediately (pg_cron is the backstop)
  const onZero = useCallback(() => {
    rpc("nudge_request", { p_request: id }).catch(() => undefined).finally(() => setTimeout(reload, 500));
  }, [id, reload]);
  const left = useCountdown(data?.pending_offer?.expires_at, data?.server_now, onZero);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Not found"} onRetry={reload} />;
  if (data.booking_id && data.request.status === "booked") return <Navigate to={`/app/bookings/${data.booking_id}`} replace />;

  const r = data.request;

  async function choose(providerId: string) {
    setChoosing(providerId);
    try {
      await rpc("choose_provider", { p_request: id, p_provider: providerId });
      toast.success("Offer sent");
      await reload();
    } catch (e) {
      toast.error((e as Error).message);
      reload();
    } finally {
      setChoosing(null);
    }
  }
  async function cancel() {
    setBusy(true);
    try {
      await rpc("cancel_request", { p_request: id });
      toast.success("Request cancelled");
      setConfirmCancel(false);
      reload();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  async function retry() {
    setBusy(true);
    try {
      const n = await rpc<number>("retry_request", { p_request: id });
      if (n > 0) toast.success("We found providers for you"); else toast.error("Still no providers available nearby. Please try again later.");
      reload();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  const untried = data.candidates.filter((c) => !c.offer);

  return (
    <div className="space-y-5 lg:grid lg:grid-cols-[minmax(0,420px)_1fr] lg:items-start lg:gap-8 lg:space-y-0">
      <div className="space-y-5 lg:sticky lg:top-24">
      <section className="relative overflow-hidden rounded-3xl bg-white p-5 shadow-soft">
        <div className="flex items-start gap-3">
          <CategoryBadge name={r.category.icon} size="lg" />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl leading-tight">{r.category.name}</h1>
            <p className="text-xs text-muted-foreground">Requested {formatDateTime(r.created_at)}{r.area && ` in ${r.area}`}</p>
            <StatusPill status={r.status} kind="request" className="mt-2" />
          </div>
        </div>
        <p className="mt-4 text-[15px] leading-relaxed text-navy">{r.description}</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-canvas px-3 py-2.5"><p className="text-xs text-muted-foreground">Call-out fee</p><p className="font-semibold tabular text-ink">{cedi(r.callout_fee)}</p></div>
          <div className="rounded-xl bg-canvas px-3 py-2.5"><p className="text-xs text-muted-foreground">Usual cost</p><p className="font-semibold tabular text-ink">{cediRange(r.estimate_min, r.estimate_max)}</p></div>
        </div>
      </section>

      {r.status === "matching" && data.pending_offer && (
        <section className="canopy relative overflow-hidden rounded-3xl px-5 pb-7 pt-8 text-center text-white" aria-live="polite">
          <div className="relative mx-auto flex h-36 w-36 items-center justify-center">
            <span className="absolute inset-0 animate-radar rounded-full border border-white/25" aria-hidden />
            <span className="absolute inset-0 animate-radar rounded-full border border-white/25 [animation-delay:1.2s]" aria-hidden />
            <CountdownRing seconds={left} total={300} />
          </div>
          <p className="mt-4 text-lg font-semibold text-white">Waiting for {data.pending_offer.provider_name}</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-navy-100">If they don't accept in time, we'll send your request to the next provider automatically.</p>
        </section>
      )}
      {r.status === "matching" && !data.pending_offer && <Spinner label="Finding the next provider" />}

      {r.status === "expired" && (
        <section className="rounded-3xl bg-white p-6 text-center shadow-soft">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-danger-50"><SearchX className="h-8 w-8 text-danger" aria-hidden /></span>
          <p className="mt-3 font-display text-lg font-semibold">No provider is available right now</p>
          <p className="text-sm text-muted-foreground">We searched up to 10 km beyond each provider's usual area.</p>
          <div className="mt-4 grid gap-2">
            <Button onClick={retry} loading={busy}><RefreshCw className="h-4 w-4" aria-hidden />Try again later</Button>
            <Button variant="outline" onClick={() => setConfirmCancel(true)}>Cancel request</Button>
          </div>
        </section>
      )}

      {r.status === "cancelled" && (
        <EmptyState icon={XCircle} title="This request was cancelled" action={<Button asChild><Link to="/app/new">Make a new request</Link></Button>} />
      )}

      </div>

      <div className="space-y-5">
      {r.status === "open" && data.favourites.length > 0 && (
        <section aria-labelledby="fav-h">
          <h2 id="fav-h" className="section-title"><Heart className="h-5 w-5 text-danger" aria-hidden />Book again</h2>
          <div className="space-y-3 2xl:grid 2xl:grid-cols-2 2xl:gap-4 2xl:space-y-0">
            {data.favourites.map((f) => (
              <ProviderCard key={f.provider.id} provider={f.provider} distanceKm={f.distance_km}
                action={<Button className="w-full" onClick={() => choose(f.provider.id)} loading={choosing === f.provider.id} disabled={!!choosing}>Choose {f.provider.full_name.split(" ")[0]}</Button>} />
            ))}
          </div>
        </section>
      )}

      {(r.status === "open" || r.status === "matching") && (
        <section aria-labelledby="list-h">
          <h2 id="list-h" className="section-title"><Users className="h-5 w-5" aria-hidden />
            {r.status === "open" ? "Choose a provider" : "Your shortlist"}
          </h2>
          {r.match_round > 1 && <p className="mb-2 text-sm text-muted-foreground">We widened the search by {(r.match_round - 1) * 5} km to find more providers.</p>}
          {data.candidates.length === 0 ? (
            <EmptyState icon={SearchX} title="No providers in range" text="Please try again later." />
          ) : (
            <div className="space-y-3 2xl:grid 2xl:grid-cols-2 2xl:gap-4 2xl:space-y-0">
              {data.candidates.map((c) => (
                <ProviderCard key={c.provider.id} provider={c.provider} distanceKm={c.distance_km} rank={c.rank}
                  highlight={c.offer?.response === "pending"}
                  action={r.status === "open" && !c.offer ? (
                    <Button className="w-full" onClick={() => choose(c.provider.id)} loading={choosing === c.provider.id} disabled={!!choosing}>Choose</Button>
                  ) : c.offer ? (
                    <Pill tone={RESPONSE_LABEL[c.offer.response]?.tone ?? "grey"}>{RESPONSE_LABEL[c.offer.response]?.label ?? c.offer.response}</Pill>
                  ) : r.status === "matching" ? (
                    <p className="text-xs text-muted-foreground">Next in line if needed</p>
                  ) : null} />
              ))}
            </div>
          )}
          {r.status === "matching" && untried.length === 0 && r.match_round < 3 && (
            <p className="mt-2 text-sm text-muted-foreground">If nobody on this list accepts, we'll widen the search automatically.</p>
          )}
          <Button variant="ghost" className="mt-4 w-full text-danger lg:w-auto" onClick={() => setConfirmCancel(true)}>Cancel request</Button>
        </section>
      )}

      </div>

      <Dialog open={confirmCancel} onOpenChange={setConfirmCancel}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this request?</DialogTitle>
            <DialogDescription>No fee is charged because no provider has been booked.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmCancel(false)}>Keep request</Button>
            <Button variant="destructive" onClick={cancel} loading={busy}>Cancel request</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/** Circular 5-minute countdown */
function CountdownRing({ seconds, total }: { seconds: number; total: number }) {
  const r = 52, c = 2 * Math.PI * r;
  const frac = Math.max(0, Math.min(1, seconds / total));
  return (
    <div className="relative h-32 w-32" aria-label={`${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds left`} role="timer">
      <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="5" />
        <circle cx="60" cy="60" r={r} fill="none" stroke={seconds < 60 ? "#EFCB8A" : "#4C9A96"} strokeWidth="5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: "stroke-dashoffset 1s linear" }} />
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-3xl font-semibold tracking-tight tabular">{mmss(seconds)}</span>
        <span className="text-[11px] text-navy-100">to accept</span>
      </span>
    </div>
  );
}
