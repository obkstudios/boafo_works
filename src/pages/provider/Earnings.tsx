import { Wallet, Banknote, Percent, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { cedi, formatDateTime } from "@/lib/utils";
import { ComingSoon, EmptyState, ErrorBox, Spinner } from "@/components/common";

interface Earnings {
  payments: { id: string; booking_id: string; payment_type: "callout_fee" | "final_payment"; amount: number; commission: number; recorded_at: string; category: string }[];
  total_collected: number; commission_owed: number; completed_jobs: number;
}

export default function EarningsPage() {
  const { data, error, loading, reload } = useAsync(() => rpc<Earnings>("provider_earnings"), []);
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Could not load"} onRetry={reload} />;
  const keep = Number(data.total_collected) - Number(data.commission_owed);
  return (
    <div className="space-y-6">
      <section className="relative -mx-4 -mt-5 overflow-hidden rounded-b-3xl lg:mx-0 lg:mt-0 lg:rounded-4xl lg:px-10 lg:py-10 lg:shadow-lift canopy px-5 pb-7 pt-6 text-white">
                <p className="text-sm text-navy-100">Total cash collected</p>
        <p className="mt-1 text-[2.6rem] font-semibold tracking-tight tabular lg:text-6xl">{cedi(data.total_collected)}</p>
        <p className="mt-1 text-sm text-navy-100">About {cedi(Math.max(0, keep))} is yours after commission.</p>
        <div className="mt-5 grid grid-cols-2 gap-2 lg:max-w-lg">
          <div className="rounded-xl bg-white/10 px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] text-white/80"><Percent className="h-3.5 w-3.5" aria-hidden />Commission owed</p>
            <p className="text-xl font-semibold tabular">{cedi(data.commission_owed)}</p>
          </div>
          <div className="rounded-xl bg-white/10 px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] text-white/80"><CheckCircle2 className="h-3.5 w-3.5" aria-hidden />Completed jobs</p>
            <p className="text-xl font-semibold tabular">{data.completed_jobs}</p>
          </div>
        </div>
      </section>
      <ComingSoon label="Pay commission with Mobile Money" />
      <section>
        <h2 className="section-title">Payments recorded</h2>
        {!data.payments.length ? (
          <EmptyState icon={Wallet} title="No payments yet" text="Cash you record after each job shows here." />
        ) : (
          <ul className="divide-y divide-navy-50 overflow-hidden rounded-3xl bg-white shadow-soft">
            {data.payments.map((p) => (
              <li key={p.id}>
                <Link to={`/pro/jobs/${p.booking_id}`} className="flex items-center justify-between gap-3 p-4 hover:bg-surface/60">
                  <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${p.payment_type === "final_payment" ? "bg-teal-50 text-teal" : "bg-amber-50 text-amber-700"}`}><Banknote className="h-5 w-5" aria-hidden /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{p.category} · {p.payment_type === "final_payment" ? "Job payment" : "Call-out fee"}</p>
                    <p className="text-xs text-muted-foreground">{formatDateTime(p.recorded_at)} · Cash</p>
                  </div>
                  <div className="text-right">
                    <p className="font-semibold tabular text-ink">{cedi(p.amount)}</p>
                    <p className="text-xs text-muted-foreground">Commission {cedi(p.commission)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
