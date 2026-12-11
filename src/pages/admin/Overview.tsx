import { Link } from "react-router-dom";
import { ShieldCheck, Clock, ClipboardList, CalendarCheck, CheckCircle2, Banknote, Percent, Flag, Wifi } from "lucide-react";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { cedi, cn } from "@/lib/utils";
import { ErrorBox, PageTitle, Spinner } from "@/components/common";

interface OverviewData {
  verified_providers: number; online_providers: number; pending_verifications: number; pending_skill_reviews: number;
  open_requests: number; active_bookings: number; completed_this_week: number; total_job_value: number;
  commission_owed: number; open_reports: number;
}

export default function Overview() {
  const { data, error, loading, reload } = useAsync(() => rpc<OverviewData>("admin_overview"), []);
  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Could not load"} onRetry={reload} />;
  const tiles = [
    { label: "Verified providers", value: data.verified_providers, icon: ShieldCheck, to: "/admin/users" },
    { label: "Online now", value: data.online_providers, icon: Wifi },
    { label: "Pending verifications", value: data.pending_verifications + data.pending_skill_reviews, icon: Clock, to: "/admin/verifications", warn: data.pending_verifications + data.pending_skill_reviews > 0 },
    { label: "Open requests", value: data.open_requests, icon: ClipboardList },
    { label: "Active bookings", value: data.active_bookings, icon: CalendarCheck, to: "/admin/bookings" },
    { label: "Completed this week", value: data.completed_this_week, icon: CheckCircle2 },
    { label: "Total job value recorded", value: cedi(data.total_job_value), icon: Banknote },
    { label: "Commission owed", value: cedi(data.commission_owed), icon: Percent },
    { label: "Open problem reports", value: data.open_reports, icon: Flag, to: "/admin/reports", warn: data.open_reports > 0 },
  ];
  const money = [
    { label: "Total job value recorded", value: cedi(data.total_job_value), icon: Banknote },
    { label: "Commission owed to Boafo", value: cedi(data.commission_owed), icon: Percent },
  ];
  return (
    <div className="space-y-6">
      <PageTitle title="Overview" subtitle="Live numbers across Boafo. Tiles with an amber edge need attention." />

      <section className="canopy relative overflow-hidden rounded-3xl p-6 text-white md:p-8">
        <div className="grid gap-6 md:grid-cols-[1.2fr_1fr_1fr] md:items-end">
          <div>
            <p className="text-sm text-navy-100">Completed this week</p>
            <p className="text-6xl font-semibold leading-none tracking-tight tabular">{data.completed_this_week}</p>
            <p className="mt-2 text-sm text-navy-100">{data.active_bookings} jobs in progress · {data.open_requests} requests waiting for a provider</p>
          </div>
          {money.map(({ label, value, icon: Icon }) => (
            <div key={label} className="rounded-2xl bg-white/10 p-4">
              <Icon className="h-5 w-5 text-amber-200" aria-hidden />
              <p className="mt-3 text-2xl font-semibold tracking-tight tabular">{value}</p>
              <p className="text-sm text-navy-100">{label}</p>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.filter((t) => !["Total job value recorded", "Commission owed", "Completed this week"].includes(t.label)).map(({ label, value, icon: Icon, to, warn }) => {
          const inner = (
            <div className={cn("flex h-full items-center gap-4 rounded-3xl bg-white p-5 shadow-soft transition-shadow hover:shadow-lift", warn && "shadow-[0_0_0_1.5px_#EFCB8A]")}>
              <span className={cn("flex h-10 w-10 items-center justify-center rounded-xl", warn ? "bg-amber-50 text-amber-700" : "bg-navy-50 text-navy")}>
                <Icon className="h-5 w-5" aria-hidden />
              </span>
              <div>
                <p className="text-2xl font-semibold leading-none tracking-tight tabular text-ink">{value}</p>
                <p className="mt-1 text-sm text-muted-foreground">{label}</p>
              </div>
            </div>
          );
          return to ? <Link key={label} to={to}>{inner}</Link> : <div key={label}>{inner}</div>;
        })}
      </div>
    </div>
  );
}
