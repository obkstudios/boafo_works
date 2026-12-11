import { Link } from "react-router-dom";
import { Plus, ChevronRight, Bot, Smartphone, ShieldCheck, FileCheck2 } from "lucide-react";
import { supabase, rpc } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useAsync } from "@/hooks/useAsync";
import type { BookingStatus, Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { CategoryBadge } from "@/components/CategoryIcon";
import { ComingSoon, ErrorBox, StatusPill } from "@/components/common";
import { Skeleton } from "@/components/ui/skeleton";
import { cedi, cediRange } from "@/lib/utils";
import { TIMELINE_STEPS } from "@/lib/status";
import { isActive, showsBooking, type MyRequest } from "./Requests";

function greeting() {
  const h = Number(new Date().toLocaleString("en-GB", { hour: "numeric", hour12: false, timeZone: "Africa/Accra" }));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

/** 0–1 progress through the happy path, for the little bar on active jobs */
function progress(r: MyRequest) {
  if (!showsBooking(r)) return 0.12;
  const i = TIMELINE_STEPS.findIndex((s) => s.key === (r.booking!.status as BookingStatus));
  return i < 0 ? 0.2 : (i + 1) / TIMELINE_STEPS.length;
}

export default function CustomerHome() {
  const { profile, customer } = useAuth();
  const cats = useAsync(async () => {
    const { data, error } = await supabase.from("service_categories").select("*").eq("is_active", true).order("sort_order");
    if (error) throw new Error(error.message);
    return data as Category[];
  }, []);
  const reqs = useAsync(() => rpc<MyRequest[]>("my_requests"), []);
  const active = (reqs.data ?? []).filter(isActive).slice(0, 3);

  return (
    <div className="space-y-7 lg:space-y-10">
      {/* Hero continues the navy header and bleeds to the screen edges */}
      <section className="canopy relative -mx-4 -mt-5 overflow-hidden rounded-b-3xl lg:mx-0 lg:mt-0 lg:rounded-4xl lg:px-10 lg:py-10 lg:shadow-lift px-5 pb-8 pt-6 text-white">
        <p className="text-sm text-navy-100">{greeting()}{customer?.community && `, ${customer.community}`}</p>
        <h1 className="mt-1 max-w-xl text-[1.75rem] leading-[1.15] text-white lg:text-[2.6rem]">
          Hi {profile?.full_name.split(" ")[0]}, what needs fixing today?
        </h1>
        <Button asChild size="lg" variant="light" className="mt-5 w-full lg:mt-7 lg:w-auto lg:px-8">
          <Link to="/app/new"><Plus className="h-[18px] w-[18px] text-teal" aria-hidden />Request a service</Link>
        </Button>
        <div className="mt-4 flex gap-4 text-xs text-navy-100">
          <span className="flex items-center gap-1.5"><ShieldCheck className="h-4 w-4 text-teal-200" aria-hidden />Verified artisans only</span>
          <span className="flex items-center gap-1.5"><FileCheck2 className="h-4 w-4 text-amber-200" aria-hidden />Price agreed first</span>
        </div>
      </section>

      {active.length > 0 && (
        <section aria-labelledby="active-h">
          <h2 id="active-h" className="section-title">In progress</h2>
          <ul className="space-y-3 md:grid md:grid-cols-2 md:gap-4 md:space-y-0 lg:grid-cols-3">
            {active.map((r) => (
              <li key={r.id}>
                <Link to={showsBooking(r) ? `/app/bookings/${r.booking!.id}` : `/app/requests/${r.id}`}
                  className="block rounded-3xl bg-white p-4 shadow-soft transition-shadow hover:shadow-lift">
                  <div className="flex items-center gap-3">
                    <CategoryBadge name={r.category.icon} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink">{r.category.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{showsBooking(r) ? r.booking!.provider_name : "Finding your provider"}</p>
                    </div>
                    <ChevronRight className="h-5 w-5 text-navy-200" aria-hidden />
                  </div>
                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-navy-50" role="progressbar" aria-valuenow={Math.round(progress(r) * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Job progress">
                      <div className="h-full rounded-full bg-teal" style={{ width: `${progress(r) * 100}%` }} />
                    </div>
                    {showsBooking(r) ? <StatusPill status={r.booking!.status} /> : <StatusPill status={r.status} kind="request" />}
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="cats-h">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 id="cats-h" className="text-[15px]">Services</h2>
          <span className="text-xs text-muted-foreground">Prices before inspection</span>
        </div>
        {cats.error && <ErrorBox message={cats.error} onRetry={cats.reload} />}
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 lg:gap-4">
          {cats.loading && Array.from({ length: 6 }).map((_, i) => <li key={i}><Skeleton className="h-40 rounded-3xl" /></li>)}
          {cats.data?.map((c) => (
            <li key={c.id}>
              <Link to={`/app/new?category=${c.slug}`}
                className="group flex h-full flex-col rounded-3xl bg-white p-4 shadow-soft transition-shadow hover:shadow-lift">
                <CategoryBadge name={c.icon} />
                <span className="mt-4 text-[15px] font-semibold leading-tight text-ink">{c.name}</span>
                <span className="mt-auto pt-3 text-[13px] leading-snug text-muted-foreground">
                  <span className="block"><span className="font-medium tabular text-ink">{cedi(c.callout_fee)}</span> call-out</span>
                  <span className="block whitespace-nowrap tabular">Jobs {cediRange(c.estimate_min, c.estimate_max)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-wrap gap-2" aria-label="Coming soon">
        <ComingSoon label={<span className="inline-flex items-center gap-1"><Bot className="h-3.5 w-3.5" aria-hidden />AI troubleshooting</span>} />
        <ComingSoon label={<span className="inline-flex items-center gap-1"><Smartphone className="h-3.5 w-3.5" aria-hidden />Mobile Money</span>} />
      </section>
    </div>
  );
}
