import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { MapPin, Clock, Briefcase, Wifi, WifiOff, ChevronRight, Star, Navigation } from "lucide-react";
import { toast } from "sonner";
import { supabase, rpc, friendlyError } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useAsync } from "@/hooks/useAsync";
import { useRealtime } from "@/hooks/useRealtime";
import { useCountdown, mmss } from "@/hooks/useCountdown";
import { playOfferAlert, unlockAudio } from "@/lib/alert";
import type { BookingStatus } from "@/lib/types";
import { ACTIVE_BOOKING } from "@/lib/status";
import { cedi, cediRange, cn, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { CategoryBadge } from "@/components/CategoryIcon";
import { SignedImage } from "@/components/SignedImage";
import { EmptyState, ErrorBox, Spinner, StatusPill } from "@/components/common";

export interface Offer {
  id: string; request_id: string; sent_at: string; expires_at: string; distance_km: number;
  category: { name: string; icon: string; estimate_min: number; estimate_max: number };
  description: string; steps_already_tried: string | null; area: string; preferred_time: string; callout_fee: number;
  customer_rating: number | null; customer_rating_count: number; photos: string[]; server_now: string;
}
export interface ProviderJob {
  id: string; status: BookingStatus; created_at: string; callout_fee: number; callout_due: boolean; cancelled_by: string | null;
  has_payment: boolean; category: { name: string; icon: string }; area: string | null; description: string; customer_name: string;
}

/** Offers already alerted in this session (kept across page changes) */
const seenOffers = new Set<string>();

export function jobNeedsAction(j: ProviderJob) {
  return ACTIVE_BOOKING.includes(j.status) || (j.status === "cancelled" && j.callout_due && !j.has_payment);
}

export default function Jobs() {
  const { provider, profile, refresh } = useAuth();
  const uid = profile!.id;
  const offers = useAsync(() => rpc<Offer[]>("get_my_offers"), []);
  const jobs = useAsync(() => rpc<ProviderJob[]>("provider_jobs"), []);
  const [toggling, setToggling] = useState(false);

  useRealtime(`offers-${uid}`, [{ table: "job_offers", filter: `provider_id=eq.${uid}` }], offers.reload);
  useRealtime(`jobs-${uid}`, [{ table: "bookings", filter: `provider_id=eq.${uid}` }], jobs.reload);

  // Alert (sound + vibration) whenever an offer we haven't seen yet appears
  useEffect(() => {
    const fresh = (offers.data ?? []).filter((o) => !seenOffers.has(o.id));
    fresh.forEach((o) => seenOffers.add(o.id));
    if (fresh.length) playOfferAlert();
  }, [offers.data]);

  async function toggleOnline(on: boolean) {
    unlockAudio(); // user gesture: allow alert sounds later
    setToggling(true);
    const { error } = await supabase.from("provider_profiles").update({ is_online: on }).eq("user_id", uid);
    setToggling(false);
    if (error) toast.error(friendlyError(error.message));
    else { toast.success(on ? "You're online – offers can reach you" : "You're offline"); refresh(); }
  }

  const active = (jobs.data ?? []).filter(jobNeedsAction);
  const past = (jobs.data ?? []).filter((j) => !jobNeedsAction(j)).slice(0, 10);
  const canGoOnline = provider?.verification_status === "approved" && profile?.account_status === "active";

  return (
    <div className="space-y-5">
      <section className={cn("relative -mx-4 -mt-5 overflow-hidden rounded-b-3xl lg:mx-0 lg:mt-0 lg:rounded-4xl lg:px-10 lg:py-10 lg:shadow-lift px-5 pb-7 pt-6 text-white",
        provider?.is_online ? "bg-teal" : "canopy")}>
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm text-white/80">
              <span className={cn("h-2.5 w-2.5 rounded-full", provider?.is_online ? "animate-live-dot bg-white" : "bg-navy-300")} aria-hidden />
              {provider?.is_online ? "Online" : "Offline"}
            </p>
            <h1 className="mt-1 text-[1.75rem] leading-[1.15] text-white lg:text-[2.6rem]">
              {provider?.is_online ? "You're receiving offers" : `Ready to work, ${profile?.full_name.split(" ")[0]}?`}
            </h1>
            <p className="mt-1 max-w-[16rem] text-sm text-white/75 lg:max-w-md">
              {provider?.is_online ? "Keep this screen open to hear new offers." : canGoOnline ? "Go online to receive job offers near you." : "You can't go online right now."}
            </p>
          </div>
          <div className="flex flex-col items-center gap-1 pt-1">
            <Switch checked={!!provider?.is_online} onCheckedChange={toggleOnline} disabled={toggling || (!canGoOnline && !provider?.is_online)} aria-label="Online"
              className="data-[state=checked]:bg-white/30 data-[state=unchecked]:bg-white/15" />
            {provider?.is_online ? <Wifi className="h-4 w-4 text-white/80" aria-hidden /> : <WifiOff className="h-4 w-4 text-white/60" aria-hidden />}
          </div>
        </div>
        <div className="mt-5 grid grid-cols-3 gap-2 lg:max-w-xl">
          {[
            ["Rating", provider?.rating_avg ? Number(provider.rating_avg).toFixed(1) : "New"],
            ["Jobs done", String(provider?.completed_jobs ?? 0)],
            ["Radius", `${provider?.service_radius_km ?? 0} km`],
          ].map(([l, v]) => (
            <div key={l} className="rounded-xl bg-white/10 px-3 py-2">
              <p className="text-[11px] text-white/70">{l}</p>
              <p className="text-lg font-semibold tabular">{v}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="space-y-5 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
      <section aria-labelledby="offers-h" aria-live="polite">
        <h2 id="offers-h" className="section-title">Incoming offers</h2>
        {offers.loading ? <Spinner /> : offers.error ? <ErrorBox message={offers.error} onRetry={offers.reload} /> : !offers.data?.length ? (
          <EmptyState icon={Briefcase} title="No offers right now" text={provider?.is_online ? "New offers will appear here with a sound." : "Go online to start receiving offers."} />
        ) : (
          <div className="space-y-3">
            {offers.data.map((o) => <OfferCard key={o.id} offer={o} onDone={() => { offers.reload(); jobs.reload(); }} />)}
          </div>
        )}
      </section>

      <section aria-labelledby="current-h">
        <h2 id="current-h" className="section-title">Current jobs</h2>
        {jobs.loading ? <Spinner /> : !active.length ? (
          <EmptyState icon={Briefcase} title="No current jobs" text="Accepted jobs show here with your next step." />
        ) : (
          <div className="space-y-3">{active.map((j) => <CurrentJobCard key={j.id} job={j} onChange={jobs.reload} />)}</div>
        )}
      </section>

      </div>

      {past.length > 0 && (
        <section aria-labelledby="past-h">
          <h2 id="past-h" className="section-title">Recent jobs</h2>
          <ul className="space-y-2 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
            {past.map((j) => (
              <li key={j.id}>
                <Link to={`/pro/jobs/${j.id}`} className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-soft">
                  <CategoryBadge name={j.category.icon} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">{j.category.name} · {j.customer_name}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(j.created_at)}</p>
                  </div>
                  <StatusPill status={j.status} />
                  <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function OfferCard({ offer, onDone }: { offer: Offer; onDone: () => void }) {
  const left = useCountdown(offer.expires_at, offer.server_now, onDone);
  const [busy, setBusy] = useState<"accept" | "decline" | null>(null);

  async function respond(accept: boolean) {
    setBusy(accept ? "accept" : "decline");
    try {
      if (accept) {
        await rpc<string>("accept_offer", { p_offer: offer.id });
        toast.success("Job accepted! Open it to see the address.");
      } else {
        await rpc("decline_offer", { p_offer: offer.id });
        toast("Offer declined");
      }
      onDone();
    } catch (e) {
      toast.error((e as Error).message);
      onDone();
    } finally { setBusy(null); }
  }

  return (
    <article className="animate-rise-in overflow-hidden rounded-3xl bg-white shadow-lift" aria-label={`Job offer: ${offer.category.name}`}>
      <div className="h-1 bg-amber" aria-hidden />
      <div className="p-5">
      <div className="flex items-center gap-3">
        <CategoryBadge name={offer.category.icon} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-amber-700">New job offer</p>
          <h3 className="truncate text-lg leading-tight">{offer.category.name}</h3>
        </div>
        <OfferTimer seconds={left} />
      </div>
      <p className="mt-4 text-[15px] leading-relaxed text-navy">{offer.description}</p>
      {offer.steps_already_tried && <p className="mt-1 text-sm text-muted-foreground">Already tried: {offer.steps_already_tried}</p>}
      {offer.photos.length > 0 && (
        <div className="mt-2 flex gap-2">{offer.photos.map((p, i) => <SignedImage key={p} bucket="request-photos" path={p} alt={`Job photo ${i + 1}`} className="h-20 w-20" />)}</div>
      )}
      <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
        <div className="flex items-center gap-1.5"><MapPin className="h-4 w-4 text-slate-500" aria-hidden /><dt className="sr-only">Area</dt><dd>{offer.area}</dd></div>
        <div className="flex items-center gap-1.5"><Navigation className="h-4 w-4 text-slate-500" aria-hidden /><dt className="sr-only">Distance</dt><dd>{Number(offer.distance_km).toFixed(1)} km away</dd></div>
        <div className="flex items-center gap-1.5"><Star className="h-4 w-4 text-amber" aria-hidden /><dt className="sr-only">Customer rating</dt>
          <dd>{offer.customer_rating ? `${Number(offer.customer_rating).toFixed(1)} (${offer.customer_rating_count})` : "New customer"}</dd></div>
        <div className="flex items-center gap-1.5"><Clock className="h-4 w-4 text-slate-500" aria-hidden /><dt className="sr-only">When</dt>
          <dd>{/^\d{4}-/.test(offer.preferred_time) ? formatDateTime(offer.preferred_time) : offer.preferred_time}</dd></div>
      </dl>
      <p className="mt-3 rounded-xl bg-canvas px-3 py-2.5 text-sm">Call-out fee <strong>{cedi(offer.callout_fee)}</strong> · usual job {cediRange(offer.category.estimate_min, offer.category.estimate_max)}</p>
      <p className="text-xs text-muted-foreground">The exact address is shown after you accept.</p>
      <div className="mt-5 grid grid-cols-2 gap-2">
        <Button size="lg" variant="outline" className="text-danger" onClick={() => respond(false)} loading={busy === "decline"} disabled={!!busy || left === 0}>Decline</Button>
        <Button size="lg" onClick={() => respond(true)} loading={busy === "accept"} disabled={!!busy || left === 0}>Accept</Button>
      </div>
      </div>
    </article>
  );
}

const NEXT_LABEL: Partial<Record<BookingStatus, string>> = {
  booked: "I'm on my way",
  en_route: "I've arrived – start inspection",
  inspecting: "Write the quote",
  quote_submitted: "Waiting for customer – view quote",
  quote_accepted: "Start work",
  quote_declined: "Collect call-out fee",
  in_progress: "Mark work completed",
  completed: "Waiting for customer to confirm",
  confirmed: "Record cash payment",
};

function CurrentJobCard({ job, onChange }: { job: ProviderJob; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const direct = job.status === "booked" ? "en_route" : job.status === "en_route" ? "inspecting" : null;
  async function advance() {
    if (!direct) return;
    setBusy(true);
    try { await rpc("provider_advance_booking", { p_booking: job.id, p_status: direct }); toast.success("Customer notified"); onChange(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  const label = job.status === "cancelled" ? `Collect call-out fee ${cedi(job.callout_fee)}` : NEXT_LABEL[job.status] ?? "Open job";
  return (
    <article className="rounded-3xl bg-white p-5 shadow-soft">
      <Link to={`/pro/jobs/${job.id}`} className="flex items-start gap-3">
        <CategoryBadge name={job.category.icon} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-ink">{job.category.name} for {job.customer_name}</p>
          <p className="truncate text-sm text-muted-foreground">{job.area ?? ""} · {job.description}</p>
          <StatusPill status={job.status} className="mt-1" />
        </div>
        <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden />
      </Link>
      {direct ? (
        <Button className="mt-3 w-full" onClick={advance} loading={busy}>{label}</Button>
      ) : (
        <Button asChild variant={["quote_submitted", "completed"].includes(job.status) ? "outline" : "default"} className="mt-3 w-full">
          <Link to={`/pro/jobs/${job.id}`}>{label}</Link>
        </Button>
      )}
    </article>
  );
}

function OfferTimer({ seconds }: { seconds: number }) {
  const r = 22, c = 2 * Math.PI * r, frac = Math.max(0, Math.min(1, seconds / 300));
  const urgent = seconds < 60;
  return (
    <div className="relative h-14 w-14 shrink-0" role="timer" aria-label={`${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds to respond`}>
      <svg viewBox="0 0 52 52" className="h-full w-full -rotate-90">
        <circle cx="26" cy="26" r={r} fill="none" stroke="#EEF3F8" strokeWidth="4" />
        <circle cx="26" cy="26" r={r} fill="none" stroke={urgent ? "#B0413E" : "#B7791F"} strokeWidth="4" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)} style={{ transition: "stroke-dashoffset 1s linear" }} />
      </svg>
      <span className={cn("absolute inset-0 flex items-center justify-center font-display text-sm font-semibold tabular", urgent ? "text-danger" : "text-amber-700")}>{mmss(seconds)}</span>
    </div>
  );
}
