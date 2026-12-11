import { useState } from "react";
import { Receipt, Flag } from "lucide-react";
import { toast } from "sonner";
import { rpc } from "@/lib/supabase";
import type { BookingDetail, Quote } from "@/lib/types";
import { cedi, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StarRating } from "./StarRating";
import { SignedImage } from "./SignedImage";

export function QuoteBreakdown({ quote, className }: { quote: Quote; className?: string }) {
  return (
    <dl className={className}>
      <div className="flex justify-between py-1 text-sm"><dt>Labour</dt><dd>{cedi(quote.labour_cost)}</dd></div>
      <div className="flex justify-between py-1 text-sm"><dt>Materials</dt><dd>{cedi(quote.materials_cost)}</dd></div>
      <div className="flex justify-between py-1 text-sm"><dt>Call-out fee (included)</dt><dd>{cedi(quote.callout_fee)}</dd></div>
      <div className="mt-2 flex items-baseline justify-between border-t border-dashed border-navy-100 pt-3"><dt className="font-semibold">Total</dt><dd className="font-display text-2xl font-semibold tabular">{cedi(quote.total)}</dd></div>
    </dl>
  );
}

export function ReceiptCard({ d }: { d: BookingDetail }) {
  const accepted = d.quotes.find((q) => q.status === "accepted");
  return (
    <section className="relative overflow-hidden rounded-3xl bg-white p-5 shadow-soft" aria-labelledby="receipt-h">
      <h2 id="receipt-h" className="mb-3 flex items-center gap-2 text-lg"><Receipt className="h-5 w-5 text-teal" aria-hidden />Receipt</h2>
      {d.payments.map((p) => (
        <div key={p.id} className="text-sm">
          {p.payment_type === "final_payment" && accepted ? (
            <QuoteBreakdown quote={accepted} />
          ) : (
            <div className="flex justify-between py-1 font-semibold"><span>Call-out fee only</span><span>{cedi(p.amount)}</span></div>
          )}
          <p className="mt-2 text-xs text-muted-foreground">Paid {cedi(p.amount)} · Cash · {formatDateTime(p.recorded_at)} · Ref {d.booking.id.slice(0, 8).toUpperCase()}</p>
        </div>
      ))}
    </section>
  );
}

export function ReviewForm({ bookingId, otherName, onDone }: { bookingId: string; otherName: string; onDone: () => void }) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (!rating) { toast.error("Choose 1 to 5 stars"); return; }
    setBusy(true);
    try {
      await rpc("submit_review", { p_booking: bookingId, p_rating: rating, p_comment: comment.trim() || null });
      toast.success("Thanks for your review");
      onDone();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <section className="rounded-3xl bg-white p-5 shadow-soft" aria-labelledby="rate-h">
      <h2 id="rate-h" className="text-lg">Rate {otherName}</h2>
      <StarRating value={rating} onChange={setRating} />
      <Textarea className="mt-2" placeholder="Optional comment" value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} aria-label="Comment" />
      <Button className="mt-3 w-full" onClick={submit} loading={busy}>Submit review</Button>
    </section>
  );
}

export function ReportProblemButton({ bookingId, onDone }: { bookingId: string; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit() {
    if (text.trim().length < 5) { toast.error("Tell us what went wrong"); return; }
    setBusy(true);
    try {
      await rpc("report_problem", { p_booking: bookingId, p_description: text.trim() });
      toast.success("Report sent. Our team will contact you.");
      setOpen(false); setText(""); onDone?.();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }
  return (
    <>
      <Button variant="outline" className="w-full" onClick={() => setOpen(true)}><Flag className="h-4 w-4" aria-hidden />Report a problem</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Report a problem</DialogTitle>
            <DialogDescription>Describe what went wrong. Our team will review it. (Full dispute handling is coming soon.)</DialogDescription>
          </DialogHeader>
          <Textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1500} aria-label="Problem description" />
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={submit} loading={busy}>Send report</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function RequestInfo({ d, showAddress }: { d: BookingDetail; showAddress: boolean }) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-soft">
      <h2 className="text-lg">Job details</h2>
      <p className="mt-2 text-sm">{d.request.description}</p>
      {d.request.steps_already_tried && <p className="mt-2 text-sm"><span className="font-medium">Already tried:</span> {d.request.steps_already_tried}</p>}
      <p className="mt-2 text-sm"><span className="font-medium">When:</span> {/^\d{4}-/.test(d.request.preferred_time) ? formatDateTime(d.request.preferred_time) : d.request.preferred_time}</p>
      {showAddress && d.request.address && <p className="mt-1 text-sm"><span className="font-medium">Address:</span> {d.request.address}{d.request.area && `, ${d.request.area}`}</p>}
      {d.photos.length > 0 && (
        <div className="mt-3 flex gap-2">
          {d.photos.map((p, i) => <SignedImage key={p} bucket="request-photos" path={p} alt={`Job photo ${i + 1}`} className="h-20 w-20" />)}
        </div>
      )}
    </section>
  );
}
