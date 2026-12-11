import { useState, type FormEvent } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { MapPin, Banknote, Navigation, Hourglass, AlertTriangle, Star } from "lucide-react";
import { toast } from "sonner";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { useRealtime } from "@/hooks/useRealtime";
import type { BookingDetail, BookingStatus } from "@/lib/types";
import { cedi, cediRange } from "@/lib/utils";
import { mapsLink } from "@/lib/geo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusTimeline } from "@/components/StatusTimeline";
import { CategoryBadge } from "@/components/CategoryIcon";
import { Chat } from "@/components/Chat";
import { Avatar, ErrorBox, Field, Spinner, StatusPill } from "@/components/common";
import { QuoteBreakdown, ReceiptCard, RequestInfo, ReviewForm } from "@/components/BookingParts";

const CANCELLABLE: BookingStatus[] = ["booked", "en_route", "inspecting", "quote_submitted", "quote_accepted"];

export default function JobDetail() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "messages" ? "messages" : "details";
  const { data: d, error, loading, reload } = useAsync(() => rpc<BookingDetail>("booking_detail", { p_booking: id }), [id]);
  useRealtime(`job-${id}`, [
    { table: "bookings", filter: `id=eq.${id}` },
    { table: "quotes", filter: `booking_id=eq.${id}` },
    { table: "payments", filter: `booking_id=eq.${id}` },
  ], reload);
  const [busy, setBusy] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "cancel" | "pay">(null);
  const [reason, setReason] = useState("");
  const [revising, setRevising] = useState(false);

  if (loading) return <Spinner />;
  if (error || !d) return <ErrorBox message={error ?? "Not found"} onRetry={reload} />;

  const b = d.booking;
  const accepted = d.quotes.find((q) => q.status === "accepted");
  const submitted = d.quotes.find((q) => q.status === "submitted");
  const paid = d.payments.length > 0;
  const payAmount = b.status === "confirmed" ? accepted?.total ?? 0 : b.callout_fee;
  const canRecord = b.status === "confirmed" || (b.status === "quote_declined" && !paid) || (b.status === "cancelled" && b.callout_due && !paid);

  async function act(key: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(key);
    try { await fn(); toast.success(ok); setDialog(null); setRevising(false); await reload(); }
    catch (e) { toast.error((e as Error).message); }
    finally { setBusy(null); }
  }
  const advance = (status: BookingStatus, ok: string) =>
    act(status, () => rpc("provider_advance_booking", { p_booking: b.id, p_status: status }), ok);

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <CategoryBadge name={d.category.icon} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="text-[1.6rem] leading-tight">{d.category.name}</h1>
          <p className="text-xs text-muted-foreground">Job ref {b.id.slice(0, 8).toUpperCase()}</p>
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

      {tab === "messages" ? <Chat bookingId={b.id} otherName={d.customer.full_name} /> : (
        <div className="space-y-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start lg:gap-6 lg:space-y-0">
          <div className="space-y-4">
          <section className="rounded-3xl bg-white p-5 shadow-soft">
            <div className="flex items-center gap-3">
              <Avatar name={d.customer.full_name} size="sm" />
              <div className="flex-1">
                <p className="font-semibold">{d.customer.full_name}</p>
                <p className="flex items-center gap-1 text-sm text-muted-foreground">
                  <Star className="h-4 w-4 text-amber" aria-hidden />
                  {d.customer.rating_avg ? `${Number(d.customer.rating_avg).toFixed(1)} (${d.customer.rating_count})` : "New customer"}
                </p>
              </div>
            </div>
            {d.request.address && (
              <div className="mt-3 rounded-lg bg-surface p-3 text-sm">
                <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 shrink-0 text-teal" aria-hidden />{d.request.address}{d.request.area && `, ${d.request.area}`}</p>
                {d.request.latitude != null && (
                  <a href={mapsLink(d.request.latitude, d.request.longitude!)} target="_blank" rel="noreferrer"
                    className="mt-2 inline-flex min-h-tap items-center gap-2 font-semibold text-teal underline">
                    <Navigation className="h-4 w-4" aria-hidden />Directions
                  </a>
                )}
              </div>
            )}
          </section>

          {/* ---------- Next action ---------- */}
          {b.status === "booked" && <Button size="lg" className="w-full" onClick={() => advance("en_route", "Customer told you're on the way")} loading={busy === "en_route"}>I'm on my way</Button>}
          {b.status === "en_route" && <Button size="lg" className="w-full" onClick={() => advance("inspecting", "Inspection started")} loading={busy === "inspecting"}>I've arrived – start inspection</Button>}
          {(b.status === "inspecting" || revising) && (
            <QuoteForm d={d} revision={revising} busy={busy === "quote"} onCancel={revising ? () => setRevising(false) : undefined}
              onSubmit={(findings, labour, materials) => act("quote", () => rpc("submit_quote", { p_booking: b.id, p_findings: findings, p_labour: labour, p_materials: materials }),
                revising ? "Revised quote sent – wait for the customer to accept" : "Quote sent to the customer")} />
          )}
          {b.status === "quote_submitted" && submitted && !revising && (
            <section className="rounded-3xl bg-white p-5 shadow-lift">
              <p className="flex items-center gap-2 font-semibold"><Hourglass className="h-5 w-5 text-amber" aria-hidden />Waiting for the customer to review your quote</p>
              <p className="mt-1 text-sm text-muted-foreground">Do not start work until they accept.</p>
              <QuoteBreakdown quote={submitted} className="mt-3" />
              <Button variant="outline" className="mt-3 w-full" onClick={() => setRevising(true)}>Change quote</Button>
            </section>
          )}
          {b.status === "quote_accepted" && (
            <>
              {accepted && <section className="rounded-3xl bg-white p-5 shadow-soft"><p className="font-semibold">Accepted quote</p><QuoteBreakdown quote={accepted} className="mt-2" /></section>}
              <Button size="lg" className="w-full" onClick={() => advance("in_progress", "Work started")} loading={busy === "in_progress"}>Start work</Button>
            </>
          )}
          {b.status === "in_progress" && !revising && (
            <div className="grid gap-2">
              <Button size="lg" className="w-full" onClick={() => advance("completed", "Customer asked to confirm")} loading={busy === "completed"}>Mark work completed</Button>
              <Button variant="warning" className="w-full" onClick={() => setRevising(true)}><AlertTriangle className="h-4 w-4" aria-hidden />Job is bigger than expected</Button>
            </div>
          )}
          {b.status === "completed" && (
            <p className="rounded-3xl bg-white p-5 text-sm shadow-soft"><Hourglass className="mr-1 inline h-4 w-4 text-amber" aria-hidden />Waiting for the customer to confirm. It confirms automatically after 24 hours.</p>
          )}
          {canRecord && (
            <Button size="lg" className="w-full" onClick={() => setDialog("pay")}>
              <Banknote className="h-5 w-5" aria-hidden />
              {b.status === "confirmed" ? `Record cash payment of ${cedi(payAmount)}` : `Collect call-out fee ${cedi(payAmount)}`}
            </Button>
          )}
          {b.status === "cancelled" && (
            <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
              <p className="font-semibold">Cancelled by {b.cancelled_by === "provider" ? "you" : "the customer"}</p>
              {b.cancel_reason && <p className="text-muted-foreground">Reason: {b.cancel_reason}</p>}
            </section>
          )}

          {paid && <ReceiptCard d={d} />}
          {(b.status === "paid" || b.status === "closed") && !d.my_review && <ReviewForm bookingId={b.id} otherName={d.customer.full_name} onDone={reload} />}
          {d.my_review && <p className="rounded-3xl bg-white p-5 text-sm shadow-soft">You rated {d.customer.full_name} {d.my_review.rating}★</p>}



          {CANCELLABLE.includes(b.status) && (
            <Button variant="ghost" className="w-full text-danger" onClick={() => setDialog("cancel")}>Cancel this job</Button>
          )}
          </div>
          <aside className="space-y-4 lg:sticky lg:top-24">
          <RequestInfo d={d} showAddress={false} />
          <section className="rounded-3xl bg-white p-5 shadow-soft">
            <h2 className="mb-4 text-lg">Progress</h2>
            <StatusTimeline status={b.status} requestedAt={d.request.created_at} firstOfferAt={d.first_offer_at} history={d.history} />
          </section>
          </aside>
        </div>
      )}

      <Dialog open={dialog === "pay"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Record cash payment</DialogTitle>
            <DialogDescription>Confirm you have received <strong>{cedi(payAmount)}</strong> in cash from {d.customer.full_name}. 10% ({cedi(Math.round(payAmount * 10) / 100)}) is added to the commission you owe Boafo.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>Not yet</Button>
            <Button loading={busy === "pay"} onClick={() => act("pay", () => rpc("record_payment", { p_booking: b.id }), "Payment recorded")}>I received {cedi(payAmount)}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "cancel"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cancel this job?</DialogTitle>
            <DialogDescription>Cancelling after accepting adds <strong>1 strike</strong> to your account and lowers your ranking. The customer will be matched with another provider.</DialogDescription>
          </DialogHeader>
          <Field label="Reason" htmlFor="reason"><Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialog(null)}>Keep job</Button>
            <Button variant="destructive" loading={busy === "cancel"} disabled={reason.trim().length < 3}
              onClick={() => act("cancel", () => rpc("provider_cancel_booking", { p_booking: b.id, p_reason: reason }), "Job cancelled")}>Cancel job</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function QuoteForm({ d, revision, busy, onSubmit, onCancel }: {
  d: BookingDetail; revision: boolean; busy: boolean; onCancel?: () => void;
  onSubmit: (findings: string, labour: number, materials: number) => void;
}) {
  const [findings, setFindings] = useState("");
  const [labour, setLabour] = useState("");
  const [materials, setMaterials] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const l = Number(labour || 0), m = Number(materials || 0);
  const total = l + m + Number(d.booking.callout_fee);
  const high = total > 1.5 * d.request.estimate_max;

  function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (findings.trim().length < 5) errs.findings = "Describe what you found and what needs doing";
    if (labour === "" || !(l >= 0)) errs.labour = "Enter the labour cost (0 if none)";
    if (materials === "" || !(m >= 0)) errs.materials = "Enter the materials cost (0 if none)";
    setErrors(errs);
    if (!Object.keys(errs).length) onSubmit(findings.trim(), l, m);
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-3xl bg-white p-5 shadow-lift">
      <h2 className="font-semibold">{revision ? "Revised quote" : "Your quote"}</h2>
      {revision && <p className="text-sm text-amber-700">The customer must accept this before you continue working.</p>}
      <Field label="What did you find?" htmlFor="findings" error={errors.findings}>
        <Textarea id="findings" value={findings} onChange={(e) => setFindings(e.target.value)} maxLength={1500} invalid={!!errors.findings} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Labour (GH₵)" htmlFor="labour" error={errors.labour}>
          <Input id="labour" type="number" inputMode="decimal" min={0} step="0.01" value={labour} onChange={(e) => setLabour(e.target.value)} invalid={!!errors.labour} />
        </Field>
        <Field label="Materials (GH₵)" htmlFor="materials" error={errors.materials}>
          <Input id="materials" type="number" inputMode="decimal" min={0} step="0.01" value={materials} onChange={(e) => setMaterials(e.target.value)} invalid={!!errors.materials} />
        </Field>
      </div>
      <div className="rounded-2xl bg-canvas p-4 text-sm">
        <div className="flex justify-between"><span>Call-out fee (included)</span><span>{cedi(d.booking.callout_fee)}</span></div>
        <div className="mt-2 flex items-baseline justify-between border-t border-line pt-2"><span className="font-medium">Total</span><span className="text-2xl font-semibold tracking-tight tabular text-ink" aria-live="polite">{cedi(total)}</span></div>
        <p className="mt-1 text-xs text-muted-foreground">Usual range for {d.category.name}: {cediRange(d.request.estimate_min, d.request.estimate_max)}</p>
        {high && <p className="mt-1 text-xs font-medium text-amber-700">The customer will see a warning that this is well above the usual range.</p>}
      </div>
      <div className="flex gap-2">
        {onCancel && <Button type="button" variant="outline" onClick={onCancel}>Back</Button>}
        <Button type="submit" className="flex-1" loading={busy}>Send quote</Button>
      </div>
    </form>
  );
}
