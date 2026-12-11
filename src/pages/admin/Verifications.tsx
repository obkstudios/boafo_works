import { Link } from "react-router-dom";
import { ShieldCheck, AlertTriangle, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { useState } from "react";
import { rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { useRealtime } from "@/hooks/useRealtime";
import { formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { EmptyState, ErrorBox, PageTitle, Pill, Spinner } from "@/components/common";
import { SignedImage } from "@/components/SignedImage";

interface Queue {
  verifications: { id: string; provider_id: string; full_name: string; created_at: string; has_certificate: boolean; skills: string[] | null; duplicate: boolean }[];
  skills: { provider_id: string; category_id: string; full_name: string; category: string; years_in_skill: number; certificate_path: string | null; created_at: string }[];
}

export default function Verifications() {
  const { data, error, loading, reload } = useAsync(() => rpc<Queue>("admin_verification_queue"), []);
  useRealtime("admin-queue", [{ table: "notifications", event: "INSERT" }], reload);
  const [busy, setBusy] = useState<string | null>(null);

  async function reviewSkill(p: string, c: string, approve: boolean) {
    setBusy(p + c);
    try { await rpc("admin_review_skill", { p_provider: p, p_category: c, p_approve: approve }); toast.success(approve ? "Skill approved" : "Skill rejected"); reload(); }
    catch (e) { toast.error((e as Error).message); } finally { setBusy(null); }
  }

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Could not load"} onRetry={reload} />;

  return (
    <div className="space-y-8">
      <section>
        <PageTitle title="Verification queue" subtitle="Oldest first. Compare the Ghana Card and selfie before approving." />
        {!data.verifications.length ? <EmptyState icon={ShieldCheck} title="Nothing to review" text="New provider submissions will appear here." /> : (
          <ul className="divide-y divide-border rounded-3xl bg-white shadow-soft">
            {data.verifications.map((v) => (
              <li key={v.id}>
                <Link to={`/admin/verifications/${v.id}`} className="flex items-center gap-4 p-4 hover:bg-surface">
                  <div className="flex-1">
                    <p className="font-semibold">{v.full_name}</p>
                    <p className="text-sm text-muted-foreground">{(v.skills ?? []).join(", ")} · submitted {formatDateTime(v.created_at)}</p>
                  </div>
                  {v.duplicate && <Pill tone="red"><AlertTriangle className="h-3.5 w-3.5" aria-hidden />Duplicate card</Pill>}
                  <Pill tone={v.has_certificate ? "teal" : "navy"}>{v.has_certificate ? "Certificate" : "Reference"}</Pill>
                  <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <h2 className="mb-2 text-lg font-semibold">Skill reviews</h2>
        <p className="mb-3 text-sm text-muted-foreground">Verified providers adding electrical, plumbing or appliance repair.</p>
        {!data.skills.length ? <EmptyState icon={ShieldCheck} title="No skills waiting" /> : (
          <ul className="space-y-3">
            {data.skills.map((s) => (
              <li key={s.provider_id + s.category_id} className="flex flex-wrap items-center gap-4 rounded-3xl bg-white p-5 shadow-soft">
                {s.certificate_path && <SignedImage bucket="verification-docs" path={s.certificate_path} alt="Trade certificate" className="h-24 w-32" />}
                <div className="flex-1">
                  <p className="font-semibold">{s.full_name} – {s.category}</p>
                  <p className="text-sm text-muted-foreground">{s.years_in_skill} years · {formatDateTime(s.created_at)}</p>
                </div>
                <Button variant="outline" onClick={() => reviewSkill(s.provider_id, s.category_id, false)} loading={busy === s.provider_id + s.category_id}>Reject</Button>
                <Button onClick={() => reviewSkill(s.provider_id, s.category_id, true)} loading={busy === s.provider_id + s.category_id}>Approve</Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
