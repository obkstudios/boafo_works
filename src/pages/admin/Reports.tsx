import { useState } from "react";
import { Link } from "react-router-dom";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import type { BookingStatus } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ComingSoon, EmptyState, ErrorBox, Field, PageTitle, Pill, Spinner, StatusPill } from "@/components/common";

interface Report { id: string; booking_id: string; description: string; status: "open" | "resolved"; resolution_note: string | null; resolved_at: string | null; created_at: string; reporter_name: string; booking_status: BookingStatus }

export default function Reports() {
  const { data, error, loading, reload } = useAsync(() => rpc<Report[]>("admin_reports"), []);
  const [selected, setSelected] = useState<Report | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  async function resolve() {
    if (!selected) return;
    setBusy(true);
    try { await rpc("admin_resolve_report", { p_report: selected.id, p_note: note }); toast.success("Marked as resolved"); setSelected(null); setNote(""); reload(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <PageTitle title="Problem reports" action={<ComingSoon label="Dispute workflow" />} />
      {loading ? <Spinner /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState icon={Flag} title="No problem reports" /> : (
        <ul className="space-y-3">
          {data.map((r) => (
            <li key={r.id} className="rounded-3xl bg-white p-5 shadow-soft">
              <div className="flex flex-wrap items-center gap-2">
                <Pill tone={r.status === "open" ? "amber" : "green"}>{r.status === "open" ? "Open" : "Resolved"}</Pill>
                <Link to={`/admin/bookings/${r.booking_id}`} className="font-mono text-sm font-semibold text-teal underline">Booking {r.booking_id.slice(0, 8).toUpperCase()}</Link>
                <StatusPill status={r.booking_status} />
                <span className="text-xs text-muted-foreground">{r.reporter_name} · {formatDateTime(r.created_at)}</span>
              </div>
              <p className="mt-2">{r.description}</p>
              {r.status === "resolved" ? <p className="mt-2 text-sm text-muted-foreground">Resolution ({formatDateTime(r.resolved_at)}): {r.resolution_note}</p>
                : <Button size="sm" className="mt-3" onClick={() => { setSelected(r); setNote(""); }}>Mark as resolved</Button>}
            </li>
          ))}
        </ul>
      )}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Resolve report</DialogTitle><DialogDescription>The customer will see this note.</DialogDescription></DialogHeader>
          <Field label="Resolution note" htmlFor="note"><Textarea id="note" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
          <DialogFooter><Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button><Button onClick={resolve} loading={busy} disabled={note.trim().length < 3}>Resolve</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
