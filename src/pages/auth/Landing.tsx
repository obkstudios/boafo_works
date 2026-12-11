import { Link } from "react-router-dom";
import { ShieldCheck, FileCheck2, Banknote, MapPin, Award } from "lucide-react";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Logo } from "@/components/Layouts";
import { CategoryBadge } from "@/components/CategoryIcon";
import { cedi } from "@/lib/utils";

const STEPS = [
  { icon: MapPin, title: "Tell us what's wrong", text: "Describe the problem, add a photo, and share your location." },
  { icon: ShieldCheck, title: "Pick a verified artisan", text: "See nearby providers with their badge, rating and distance." },
  { icon: FileCheck2, title: "Approve the quote", text: "They inspect first. Work starts only when you accept the price." },
  { icon: Banknote, title: "Pay cash when it's done", text: "Confirm the job, pay in cash and get a receipt in the app." },
];

export default function Landing() {
  const [cats, setCats] = useState<Category[]>([]);
  useEffect(() => {
    supabase.from("service_categories").select("*").eq("is_active", true).order("sort_order")
      .then(({ data }) => setCats((data ?? []) as Category[]));
  }, []);

  return (
    <div className="min-h-screen bg-canvas">
      <section className="canopy relative overflow-hidden text-white">
        <header className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <Logo light />
          <Button asChild variant="light" size="sm"><Link to="/login">Log in</Link></Button>
        </header>

        <div className="mx-auto grid max-w-5xl gap-10 px-4 pb-20 pt-8 md:grid-cols-[1.1fr_.9fr] md:items-center md:pb-28 md:pt-14">
          <div className="animate-rise-in">
            <p className="text-sm font-medium text-amber-200">Boafo means "helper" in Twi</p>
            <h1 className="mt-3 text-[2.4rem] leading-[1.05] text-white md:text-[3.5rem]">
              Verified artisans for your home, without the guesswork.
            </h1>
            <p className="mt-4 max-w-md text-lg text-navy-100">
              Plumbers, electricians, cleaners and more near you in Accra and Tema. You agree the price before any work starts.
            </p>
            <div className="mt-7 flex flex-col gap-3 sm:flex-row">
              <Button asChild size="lg"><Link to="/signup?role=customer">I need a service</Link></Button>
              <Button asChild size="lg" variant="light"><Link to="/signup?role=provider">I offer a service</Link></Button>
            </div>
          </div>

          {/* A sample offer card shows what the product actually looks like */}
          <div className="relative mx-auto w-full max-w-sm" aria-hidden>
                        <div className="relative rounded-3xl bg-white p-6 text-navy shadow-[0_24px_60px_-20px_rgba(0,0,0,.45)]">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-navy-50 font-semibold text-navy">KB</span>
                <div>
                  <p className="font-display text-lg font-semibold">Kofi Boateng</p>
                  <p className="text-sm text-muted-foreground">Plumbing</p>
                </div>
                <span className="chip ml-auto bg-teal-50 text-teal-700"><Award className="h-3.5 w-3.5" />Certified</span>
              </div>
              <div className="mt-5 grid grid-cols-3 divide-x divide-line border-y border-line py-3 text-center">
                {[["4.8", "rating"], ["2.9 km", "away"], ["12 yrs", "experience"]].map(([v, l]) => (
                  <div key={l} className="px-2">
                    <p className="font-semibold tabular text-ink">{v}</p>
                    <p className="text-xs text-muted-foreground">{l}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 space-y-1.5 text-sm">
                <p className="flex justify-between"><span>Labour</span><span>GH₵200</span></p>
                <p className="flex justify-between"><span>Materials</span><span>GH₵100</span></p>
                <p className="flex justify-between"><span>Call-out fee</span><span>GH₵60</span></p>
                <p className="flex justify-between border-t border-dashed border-line pt-2.5 font-semibold text-ink"><span>Quote total</span><span className="text-lg tabular">GH₵360</span></p>
              </div>
              <div className="mt-5 rounded-xl bg-teal py-3 text-center text-[15px] font-medium text-white">Accept quote</div>
            </div>
          </div>
        </div>
        <div className="kente absolute inset-x-0 bottom-0" aria-hidden />
      </section>

      <main className="mx-auto max-w-5xl px-4 pb-16">
        <section className="mt-12" aria-labelledby="how-h">
          <h2 id="how-h" className="text-2xl">How a job works</h2>
          <ol className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
              <li key={title} className="relative rounded-3xl bg-white p-6 shadow-soft">
                <span className="absolute right-5 top-5 text-sm font-medium tabular text-slate-400" aria-hidden>{i + 1}</span>
                <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy-50 text-navy"><Icon className="h-5 w-5" aria-hidden /></span>
                <p className="mt-4 font-semibold leading-tight text-ink">{title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{text}</p>
              </li>
            ))}
          </ol>
        </section>

        {cats.length > 0 && (
          <section className="mt-12" aria-labelledby="svc-h">
            <h2 id="svc-h" className="text-2xl">Services and call-out fees</h2>
            <p className="mt-1 text-sm text-muted-foreground">The call-out fee covers the visit and inspection. It's included in your final quote.</p>
            <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
              {cats.map((c) => (
                <li key={c.id} className="rounded-3xl bg-white p-4 shadow-soft">
                  <CategoryBadge name={c.icon} />
                  <p className="mt-4 font-semibold text-ink">{c.name}</p>
                  <p className="text-sm text-muted-foreground">Call-out {cedi(c.callout_fee)}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-12 overflow-hidden rounded-3xl bg-navy text-white">
          <div className="kente" aria-hidden />
          <div className="grid gap-6 p-6 md:grid-cols-[1fr_auto] md:items-center md:p-10">
            <div>
              <h2 className="text-2xl text-white md:text-3xl">Are you a skilled artisan?</h2>
              <p className="mt-2 max-w-md text-navy-100">Get verified once, go online when you're free, and receive jobs near you. Keep 90% of every job.</p>
            </div>
            <Button asChild size="lg" variant="warning"><Link to="/signup?role=provider">Join as a provider</Link></Button>
          </div>
        </section>
      </main>
    </div>
  );
}
