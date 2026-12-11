import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ShieldCheck } from "lucide-react";
import { Logo } from "@/components/Layouts";

export function AuthCard({ title, subtitle, children, footer }: { title: string; subtitle?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[1fr_minmax(420px,520px)]">
      {/* Brand panel: a slim band on phones, a full column on desktop */}
      <aside className="canopy relative overflow-hidden text-white">
        <div className="mx-auto flex max-w-lg flex-col px-5 pb-16 pt-6 lg:h-full lg:max-w-none lg:justify-between lg:p-12">
          <Link to="/" aria-label="Boafo home"><Logo light /></Link>
          <div className="hidden lg:block">
            <p className="max-w-md text-[2.6rem] font-semibold leading-[1.08] tracking-[-0.03em]">
              A trusted pair of hands for every home in Ghana.
            </p>
            <p className="mt-4 max-w-sm text-navy-100">
              Every artisan on Boafo has had their Ghana Card, selfie and documents checked by our team.
            </p>
          </div>
          <p className="hidden items-center gap-2 text-sm text-navy-200 lg:flex">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Your phone number is never shared.
          </p>
        </div>
        <div className="kente absolute inset-x-0 bottom-0 lg:hidden" aria-hidden />
      </aside>

      <main className="relative -mt-10 px-4 pb-10 lg:mt-0 lg:flex lg:flex-col lg:justify-center lg:px-12">
        <div className="mx-auto w-full max-w-sm rounded-3xl bg-white p-6 shadow-lift lg:max-w-md lg:p-9 lg:shadow-none">
          <h1 className="text-[1.75rem] leading-tight">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
          <div className="mt-6">{children}</div>
        </div>
        {footer && <div className="mx-auto mt-5 max-w-sm text-center text-sm">{footer}</div>}
      </main>
    </div>
  );
}
