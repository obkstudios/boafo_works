import { Link, useParams } from "react-router-dom";
import { ChevronLeft } from "lucide-react";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import type { BookingDetail } from "@/lib/types";
import { BOOKING_STATUS } from "@/lib/status";
import { cedi, formatDateTime } from "@/lib/utils";
import { ErrorBox, Pill, Spinner, StatusPill } from "@/components/common";
import { RequestInfo } from "@/components/BookingParts";

export default function AdminBookingDetail() {
  const { id = "" } = useParams();
  const { data: d, error, loading, reload } = useAsync(() => rpc<BookingDetail>("booking_detail", { p_booking: id }), [id]);
  if (loading) return <Spinner />;
  if (error || !d) return <ErrorBox message={error ?? "Not found"} onRetry={reload} />;
  const b = d.booking;
  return (
    <div className="space-y-6">
      <Link to="/admin/bookings" className="inline-flex min-h-tap items-center gap-1 text-sm text-teal"><ChevronLeft className="h-4 w-4" aria-hidden />All bookings</Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">{d.category.name} · {b.id.slice(0, 8).toUpperCase()}</h1>
        <StatusPill status={b.status} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
          <h2 className="mb-2 font-semibold">Parties</h2>
          <p><strong>Customer:</strong> {d.customer.full_name}</p>
          <p><strong>Provider:</strong> {d.provider?.full_name} {d.provider && <Pill tone="teal">{d.provider.trust_badge}</Pill>}</p>
          <p className="mt-2"><strong>Call-out fee:</strong> {cedi(b.callout_fee)}</p>
          {b.cancelled_by && <p><strong>Cancelled by:</strong> {b.cancelled_by} – {b.cancel_reason ?? "no reason"}{b.callout_due && " (call-out fee due)"}</p>}
        </section>
        <section className="rounded-3xl bg-white p-5 text-sm shadow-soft lg:col-span-2">
          <h2 className="mb-2 font-semibold">Status history (audit trail)</h2>
          <ol className="space-y-1">
            <li className="flex justify-between"><span>Requested</span><span className="text-muted-foreground">{formatDateTime(d.request.created_at)}</span></li>
            {d.first_offer_at && <li className="flex justify-between"><span>First offer sent</span><span className="text-muted-foreground">{formatDateTime(d.first_offer_at)}</span></li>}
            {d.history.map((h, i) => (
              <li key={i} className="flex justify-between"><span>{BOOKING_STATUS[h.status]?.label ?? h.status}</span><span className="text-muted-foreground">{formatDateTime(h.changed_at)}</span></li>
            ))}
          </ol>
        </section>
      </div>
      <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
        <h2 className="mb-2 font-semibold">Quotes</h2>
        {!d.quotes.length ? <p className="text-muted-foreground">No quotes.</p> : (
          <table className="w-full">
            <thead className="text-left text-xs uppercase text-muted-foreground"><tr><th className="py-1">Version</th><th>Findings</th><th>Labour</th><th>Materials</th><th>Call-out</th><th>Total</th><th>Status</th><th>Submitted</th></tr></thead>
            <tbody>{d.quotes.map((q) => (
              <tr key={q.id} className="border-t border-border align-top"><td className="py-2">v{q.version}</td><td className="max-w-xs">{q.findings}</td><td>{cedi(q.labour_cost)}</td><td>{cedi(q.materials_cost)}</td><td>{cedi(q.callout_fee)}</td><td className="font-semibold">{cedi(q.total)}</td><td>{q.status}</td><td>{formatDateTime(q.submitted_at)}</td></tr>
            ))}</tbody>
          </table>
        )}
      </section>
      <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
        <h2 className="mb-2 font-semibold">Payments</h2>
        {!d.payments.length ? <p className="text-muted-foreground">No payments recorded.</p> : d.payments.map((p) => (
          <p key={p.id}>{p.payment_type === "final_payment" ? "Final payment" : "Call-out fee"}: <strong>{cedi(p.amount)}</strong> cash · commission {cedi(p.commission)} · {formatDateTime(p.recorded_at)}</p>
        ))}
      </section>
      <RequestInfo d={d} showAddress />
      {d.reports.length > 0 && (
        <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
          <h2 className="mb-2 font-semibold">Problem reports</h2>
          {d.reports.map((r) => <p key={r.id}>{formatDateTime(r.created_at)} – {r.description} <Pill tone={r.status === "open" ? "amber" : "green"}>{r.status}</Pill></p>)}
        </section>
      )}
    </div>
  );
}
