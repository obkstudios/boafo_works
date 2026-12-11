import { useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, Banknote, Heart, CheckCircle2, XCircle, MapPin } from "lucide-react";
import { toast } from "sonner";
import { supabase, rpc, friendlyError } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { useRealtime } from "@/hooks/useRealtime";
import type { BookingDetail } from "@/lib/types";
import { cedi, cediRange, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ProviderCard } from "@/components/ProviderCard";
import { StatusTimeline } from "@/components/StatusTimeline";
import { Chat } from "@/components/Chat";
import { ErrorBox, Spinner, StatusPill } from "@/components/common";
import { CategoryBadge } from "@/components/CategoryIcon";
import { QuoteBreakdown, ReceiptCard, ReportProblemButton, RequestInfo, ReviewForm } from "@/components/BookingParts";

export default function CustomerBookingDetail() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "messages" ? "messages" : "details";
  const { data: d, error, loading, reload } = useAsync(() => rpc<BookingDetail>("booking_detail", { p_booking: id }), [id]);
  useRealtime(`booking-${id}`, [
    { table: "bookings", filter: `id=eq.${id}` },
    { table: "quotes", filter: `booking_id=eq.${id}` },
    { table: "payments", filter: `booking_id=eq.${id}` },
  ], reload);

  const [dialog, setDialog] = useState<null | "decline" | "cancel">(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  if (loading) return <Spinner />;
  if (error || !d) return <ErrorBox message={error ?? "Not found"} onRetry={reload} />;

  const b = d.booking;
  const pending = d.quotes.find((q) => q.status === "submitted");
  const accepted = d.quotes.find((q) => q.status === "accepted");
  const isRevision = (pending?.version ?? 1) > 1;
  const wellAbove = pending && pending.total > 1.5 * d.request.estimate_max;
  const paid = d.payments.length > 0;
  const providerName = d.provider?.full_name ?? "your provider";

  async function act(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.success(ok); setDialog(null); await reload(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  }

  async function toggleFavourite() {
    if (!d) return;
    setBusy("fav");
    const q = d.is_favourite
      ? supabase.from("favourite_providers").delete().eq("customer_id", b.customer_id).eq("provider_id", b.provider_id)
      : supabase.from("favourite_providers").insert({ customer_id: b.customer_id, provider_id: b.provider_id });
    const { error } = await q;
    setBusy(null);
    if (error) toast.error(friendlyError(error.message));
    else { toast.success(d.is_favourite ? "Removed from favourites" : "Added to favourites"); reload(); }
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <CategoryBadge name={d.category.icon} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[1.6rem] leading-tight">{d.category.name}</h1>
          <p className="text-xs text-muted-foreground">Booking ref {b.id.slice(0, 8).toUpperCase()}</p>
        </div>
        <StatusPill status={b.status} />
      </div>

      <div className="tabs grid-cols-2 lg:max-w-sm" role="tablist">
        {(["details", "messages"] as const).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setParams(t === "messages" ? { tab: "messages" } : {}, { replace: true })}
            className="tab">
            {t === "details" ? "Details" : "Messages"}
          </button>
        ))}
      </div>

      {tab === "messages" ? (
        <Chat bookingId={b.id} otherName={providerName} />
      ) : (
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 lg:space-y-0">
          <div className="space-y-4">
          {/* ---------- Action area by status ---------- */}
          {b.status === "quote_submitted" && pending && (
            <section className="overflow-hidden rounded-3xl bg-white shadow-lift" aria-labelledby="quote-h">
              <div className="h-1 bg-amber" aria-hidden />
              <div className="p-5">
              <h2 id="quote-h" className="text-lg">{isRevision ? "Revised quote – please review" : "Quote from " + providerName}</h2>
              {isRevision && <p className="text-sm text-muted-foreground">The job turned out bigger than expected. Work is paused until you accept.</p>}
              <p className="mt-2 text-sm"><span className="font-medium">Findings:</span> {pending.findings}</p>
              <QuoteBreakdown quote={pending} className="mt-3" />
              {wellAbove && (
                <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-700" role="alert">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
                  This is well above the usual range ({cediRange(d.request.estimate_min, d.request.estimate_max)}). Ask the provider to explain before accepting.
                </p>
              )}
              <div className="mt-4 grid gap-2">
                <Button size="lg" onClick={() => act("accept", () => rpc("respond_quote", { p_quote: pending.id, p_accept: true }), "Quote accepted")} loading={busy === "accept"}>
                  <CheckCircle2 className="h-5 w-5" aria-hidden />Accept quote
                </Button>
                <Button size="lg" variant="outline" className="border-danger text-danger" onClick={() => setDialog("decline")}>
                  <XCircle className="h-5 w-5" aria-hidden />Decline – pay call-out fee only
                </Button>
              </div>
              </div>
            </section>
          )}

          {b.status === "completed" && (
            <section className="overflow-hidden rounded-3xl bg-white p-5 shadow-lift">
              <h2 className="text-lg">Is the job done?</h2>
              <p className="text-sm text-muted-foreground">Check the work, then confirm. It will confirm automatically 24 hours after completion.</p>
              <div className="mt-3 grid gap-2">
                <Button size="lg" onClick={() => act("confirm", () => rpc("confirm_booking", { p_booking: b.id }), "Thanks for confirming")} loading={busy === "confirm"}>
                  <CheckCircle2 className="h-5 w-5" aria-hidden />Confirm job is done
                </Button>
                <ReportProblemButton bookingId={b.id} onDone={reload} />
              </div>
            </section>
          )}

          {(b.status === "confirmed" || (b.status === "quote_declined" && !paid) || (b.status === "cancelled" && b.callout_due && !paid)) && (
            <section className="relative overflow-hidden rounded-3xl bg-teal p-6 text-white">
                            <p className="flex items-center gap-2 text-sm text-teal-50"><Banknote className="h-5 w-5" aria-hidden />Pay in cash</p>
              <p className="mt-1 text-4xl font-semibold tracking-tight tabular">{cedi(b.status === "confirmed" ? accepted?.total : b.callout_fee)}</p>
              <p className="text-sm text-teal-50">{b.status === "confirmed" ? "Waiting for provider to record payment." : "Call-out fee only. Waiting for provider to record payment."}</p>
            </section>
          )}

          {b.status === "cancelled" && (
            <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
              <p className="font-semibold">Cancelled by {b.cancelled_by === "customer" ? "you" : "the provider"}</p>
              {b.cancel_reason && <p className="text-muted-foreground">Reason: {b.cancel_reason}</p>}
              {b.callout_due ? <p className="mt-1">The call-out fee of {cedi(b.callout_fee)} is due because the provider had already set off.</p> : <p className="mt-1">No fee is due.</p>}
            </section>
          )}

          {paid && <ReceiptCard d={d} />}
          {(b.status === "paid" || b.status === "closed") && !d.my_review && (
            <ReviewForm bookingId={b.id} otherName={providerName} onDone={reload} />
          )}
          {d.my_review && <p className="rounded-3xl bg-white p-5 text-sm shadow-soft">You rated {providerName} {d.my_review.rating}★{d.my_review.comment && ` – "${d.my_review.comment}"`}</p>}

          <RequestInfo d={d} showAddress />
          {d.request.latitude != null && (
            <a className="flex min-h-tap items-center gap-2 text-sm text-teal underline" href={`https://www.google.com/maps?q=${d.request.latitude},${d.request.longitude}`} target="_blank" rel="noreferrer">
              <MapPin className="h-4 w-4" aria-hidden />Job location on map
            </a>
          )}

          {(b.status === "paid" || b.status === "closed" || b.status === "confirmed") && <ReportProblemButton bookingId={b.id} onDone={reload} />}
          {d.reports.length > 0 && (
            <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
              <h2 className="font-semibold">Your reports</h2>
              {d.reports.map((r) => (
                <p key={r.id} className="mt-1">{r.description} – <strong>{r.status === "resolved" ? `Resolved: ${r.resolution_note}` : "Under review"}</strong></p>
              ))}
            </section>
          )}

          {["booked", "en_route", "inspecting"].includes(b.status) && (
            <Button variant="ghost" className="w-full text-danger" onClick={() => setDialog("cancel")}>Cancel booking</Button>
          )}
          </div>
          <aside className="space-y-4 lg:sticky lg:top-24">
          {d.provider && (
            <ProviderCard provider={d.provider}
              footer={(b.status === "paid" || b.status === "closed") ? (
                <Button variant="outline" className="mt-3 w-full" onClick={toggleFavourite} loading={busy === "fav"}>
                  <Heart className={cn("h-4 w-4", d.is_favourite && "fill-danger text-danger")} aria-hidden />
                  {d.is_favourite ? "In your favourites" : "Add to favourites"}
                </Button>
              ) : null} />
          )}

          <section className="rounded-3xl bg-white p-5 shadow-soft" aria-labelledby="tl-h">
            <h2 id="tl-h" className="mb-4 text-lg">Progress</h2>
            <StatusTimeline status={b.status} requestedAt={d.request.created_at} firstOfferAt={d.first_offer_at} history={d.history} />
          </section>

          </aside>
        </div>
      )}

      <Dialog open={dialog === "decline"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Decline this quote?</DialogTitle>
            <DialogDescription>
              The job will end here. You will pay only the call-out fee of <strong>{cedi(b.callout_fee)}</strong> in cash to {providerName}.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>Go back</Button>
            <Button variant="destructive" loading={busy === "decline"}
              onClick={() => act("decline", () => rpc("respond_quote", { p_quote: pending!.id, p_accept: false }), "Quote declined")}>
              Decline quote
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "cancel"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this booking?</DialogTitle>
            <DialogDescription>
              {b.status === "booked"
                ? "The provider hasn't set off yet, so cancelling is free."
                : <>The provider is already on the way. If you cancel now, the call-out fee of <strong>{cedi(b.callout_fee)}</strong> is due.</>}
            </DialogDescription>
          </DialogHeader>
          <Textarea placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>Keep booking</Button>
            <Button variant="destructive" loading={busy === "cancel"}
              onClick={() => act("cancel", () => rpc("customer_cancel_booking", { p_booking: b.id, p_reason: reason }), "Booking cancelled")}>
              {b.status === "booked" ? "Cancel for free" : `Cancel and owe ${cedi(b.callout_fee)}`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
