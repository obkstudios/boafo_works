import { useState } from "react";
import { Search, Users as UsersIcon } from "lucide-react";
import { toast } from "sonner";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { cedi, displayPhone, formatDate } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { EmptyState, ErrorBox, Field, PageTitle, Pill, Spinner } from "@/components/common";

interface UserRow {
  id: string; role: string; full_name: string; phone: string; email: string; account_status: string; status_reason: string | null; created_at: string;
  verification_status: string | null; trust_badge: string | null; strike_count: number | null; rating_avg: number | null;
  completed_jobs: number | null; commission_owed: number | null; community: string | null;
}

export default function Users() {
  const [role, setRole] = useState("");
  const [search, setSearch] = useState("");
  const { data, error, loading, reload } = useAsync(() => rpc<UserRow[]>("admin_list_users", { p_role: role || null, p_search: search.trim() || null }), [role, search]);
  const [selected, setSelected] = useState<UserRow | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  async function setStatus(status: "active" | "suspended") {
    if (!selected) return;
    setBusy(true);
    try {
      await rpc("admin_set_account_status", { p_user: selected.id, p_status: status, p_reason: reason });
      toast.success(status === "active" ? "Account reactivated" : "Account suspended");
      setSelected(null); setReason(""); reload();
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <PageTitle title="Users" />
      <div className="mb-4 grid gap-2 rounded-3xl bg-white p-4 shadow-soft sm:grid-cols-3">
        <div className="relative sm:col-span-2">
          <Search className="absolute left-3 top-3 h-5 w-5 text-slate-400" aria-hidden />
          <Input placeholder="Name, email or phone" aria-label="Search users" value={search} onChange={(e) => setSearch(e.target.value)} className="pl-10" />
        </div>
        <NativeSelect aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="">All roles</option><option value="customer">Customers</option><option value="provider">Providers</option><option value="admin">Admins</option>
        </NativeSelect>
      </div>
      {loading ? <Spinner /> : error ? <ErrorBox message={error} onRetry={reload} /> : !data?.length ? <EmptyState icon={UsersIcon} title="No users found" /> : (
        <div className="overflow-x-auto rounded-3xl bg-white shadow-soft">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
              <tr><th className="p-3">Name</th><th className="p-3">Role</th><th className="p-3">Contact</th><th className="p-3">Area</th><th className="p-3">Provider</th><th className="p-3">Status</th><th className="p-3">Joined</th><th className="p-3" /></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {data.map((u) => (
                <tr key={u.id}>
                  <td className="p-3 font-medium">{u.full_name}</td>
                  <td className="p-3 capitalize">{u.role}</td>
                  <td className="p-3">{u.email}<span className="block text-xs text-muted-foreground">{displayPhone(u.phone)}</span></td>
                  <td className="p-3">{u.community ?? "–"}</td>
                  <td className="p-3 text-xs">{u.role === "provider" ? <>{u.verification_status} · {u.trust_badge}<br />{u.completed_jobs} jobs · {u.strike_count} strikes · owes {cedi(u.commission_owed ?? 0)}</> : "–"}</td>
                  <td className="p-3"><Pill tone={u.account_status === "active" ? "green" : "red"}>{u.account_status}</Pill>{u.status_reason && <span className="block text-xs text-muted-foreground">{u.status_reason}</span>}</td>
                  <td className="p-3">{formatDate(u.created_at)}</td>
                  <td className="p-3">{u.role !== "admin" && <Button size="sm" variant="outline" onClick={() => { setSelected(u); setReason(""); }}>{u.account_status === "active" ? "Suspend" : "Reactivate"}</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected?.account_status === "active" ? "Suspend" : "Reactivate"} {selected?.full_name}</DialogTitle>
            <DialogDescription>{selected?.account_status === "active" ? "They can still log in but can't create requests or receive offers. They will be notified." : "They will regain full access and be notified."}</DialogDescription>
          </DialogHeader>
          <Field label="Reason (required)" htmlFor="r"><Textarea id="r" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelected(null)}>Cancel</Button>
            {selected?.account_status === "active"
              ? <Button variant="destructive" onClick={() => setStatus("suspended")} loading={busy} disabled={reason.trim().length < 3}>Suspend</Button>
              : <Button onClick={() => setStatus("active")} loading={busy} disabled={reason.trim().length < 3}>Reactivate</Button>}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
