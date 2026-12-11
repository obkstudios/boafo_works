import { useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, Search } from "lucide-react";
import { supabase, rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import type { BookingStatus, Category } from "@/lib/types";
import { BOOKING_STATUS } from "@/lib/status";
import { cedi, formatDateTime } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { EmptyState, ErrorBox, PageTitle, Spinner, StatusPill } from "@/components/common";

interface Row { id: string; status: BookingStatus; created_at: string; category: string; callout_fee: number; customer_name: string; provider_name: string; area: string | null; total: number | null; paid: number }

export default function Bookings() {
  const [status, setStatus] = useState("");
  const [category, setCategory] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [search, setSearch] = useState("");
  const cats = useAsync(async () => ((await supabase.from("service_categories").select("id, name").order("sort_order")).data ?? []) as Pick<Category, "id" | "name">[], []);
  const { data, error, loading, reload } = useAsync(() => rpc<Row[]>("admin_bookings", {
    p_status: status || null, p_category: category || null, p_from: from || null, p_to: to || null, p_search: search.trim() || null,
  }), [status, category, from, to, search]);

  return (
    <div>
      <PageTitle title="Bookings" />
      <div className="mb-4 grid gap-2 rounded-3xl bg-white p-4 shadow-soft sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative lg:col-span-1">
          <Search className="absolute left-3 top-3 h-5 w-5 text-slate-400" aria-hidden />
          <Input placeholder="Name, area or ref" aria-label="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
        </div>
        <NativeSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(BOOKING_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </NativeSelect>
        <NativeSelect aria-label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
        <Input type="date" aria-label="From date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" aria-label="To date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {loading ? <Spinner /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? (
        <EmptyState icon={CalendarCheck} title="No bookings match" />
      ) : (
        <div className="overflow-x-auto rounded-3xl bg-white shadow-soft">
          <table className="w-full min-w-[800px] text-sm">
            <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
              <tr><th className="p-3">Ref</th><th className="p-3">Date</th><th className="p-3">Category</th><th className="p-3">Customer</th><th className="p-3">Provider</th><th className="p-3">Status</th><th className="p-3 text-right">Quote</th><th className="p-3 text-right">Paid</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((r) => (
                <tr key={r.id} className="hover:bg-surface">
                  <td className="p-3"><Link to={`/admin/bookings/${r.id}`} className="font-mono font-semibold text-teal underline">{r.id.slice(0, 8).toUpperCase()}</Link></td>
                  <td className="p-3">{formatDateTime(r.created_at)}</td>
                  <td className="p-3">{r.category}{r.area && <span className="block text-xs text-muted-foreground">{r.area}</span>}</td>
                  <td className="p-3">{r.customer_name}</td>
                  <td className="p-3">{r.provider_name}</td>
                  <td className="p-3"><StatusPill status={r.status} /></td>
                  <td className="p-3 text-right">{r.total != null ? cedi(r.total) : "–"}</td>
                  <td className="p-3 text-right">{r.paid ? cedi(r.paid) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
