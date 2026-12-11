import { useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { supabase, rpc } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import { displayPhone, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ErrorBox, Field, Pill, Spinner } from "@/components/common";
import { SignedImage } from "@/components/SignedImage";
import { DAYS } from "@/pages/provider/AvailabilityEditor";

interface Detail {
  verification: {
    id: string; status: string; ghana_card_number: string; ghana_card_image_path: string; selfie_image_path: string; selfie_consent_at: string;
    proof_of_address_path: string; trade_certificate_path: string | null; reference_letter_path: string | null; created_at: string;
  };
  profile: { full_name: string; phone: string; email: string; account_status: string; created_at: string };
  provider: { bio: string; years_experience: number; base_address: string; community: string | null; service_radius_km: number; business_name: string | null };
  skills: { name: string; years_in_skill: number; requires_certificate: boolean }[];
  availability: { day_of_week: number; start_time: string; end_time: string }[];
  duplicate_card_accounts: { provider_id: string; full_name: string; status: string; created_at: string }[];
  duplicate_phone_accounts: { id: string; full_name: string; role: string }[];
  previous: { status: string; rejection_reason: string | null; created_at: string }[];
}

export default function VerificationDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { data: d, error, loading, reload } = useAsync(() => rpc<Detail>("admin_verification_detail", { p_verification: id }), [id]);
  const [dialog, setDialog] = useState<null | "approve" | "reject">(null);
  const [badge, setBadge] = useState<"standard" | "certified">("standard");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !d) return <ErrorBox message={error ?? "Not found"} onRetry={reload} />;
  const v = d.verification;
  const hasDup = d.duplicate_card_accounts.length > 0 || d.duplicate_phone_accounts.length > 0;

  async function decide(approve: boolean) {
    setBusy(true);
    try {
      await rpc("admin_review_verification", { p_verification: id, p_approve: approve, p_badge: approve ? badge : null, p_reason: approve ? null : reason });
      // transactional email (best effort – in-app notification already sent)
      supabase.functions.invoke("verification-email", { body: { verification_id: id } }).catch(() => undefined);
      toast.success(approve ? "Provider approved" : "Provider rejected");
      navigate("/admin/verifications");
    } catch (e) { toast.error((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-6">
      <Link to="/admin/verifications" className="inline-flex min-h-tap items-center gap-1 text-sm text-teal"><ChevronLeft className="h-4 w-4" aria-hidden />Back to queue</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{d.profile.full_name}</h1>
          <p className="text-sm text-muted-foreground">{d.profile.email} · {displayPhone(d.profile.phone)} · joined {formatDateTime(d.profile.created_at)}</p>
        </div>
        {v.status === "pending" ? (
          <div className="flex gap-2">
            <Button variant="destructive" onClick={() => setDialog("reject")}>Reject</Button>
            <Button onClick={() => { setBadge(v.trade_certificate_path ? "certified" : "standard"); setDialog("approve"); }}>Approve</Button>
          </div>
        ) : <Pill tone={v.status === "approved" ? "green" : "red"}>{v.status}</Pill>}
      </div>

      {hasDup ? (
        <div className="rounded-xl border border-danger-100 bg-danger-50 p-4 text-sm text-danger-700" role="alert">
          <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-5 w-5" aria-hidden />Possible duplicate</p>
          {d.duplicate_card_accounts.map((x) => <p key={x.provider_id}>Same Ghana Card on {x.full_name} ({x.status}, {formatDateTime(x.created_at)})</p>)}
          {d.duplicate_phone_accounts.map((x) => <p key={x.id}>Same phone on {x.full_name} ({x.role})</p>)}
        </div>
      ) : (
        <p className="flex items-center gap-2 text-sm text-teal-700"><CheckCircle2 className="h-4 w-4" aria-hidden />No other account uses this Ghana Card number or phone.</p>
      )}

      <section>
        <h2 className="mb-2 font-semibold">Identity check – Ghana Card {v.ghana_card_number}</h2>
        <div className="grid gap-4 md:grid-cols-2">
          <figure className="rounded-3xl bg-white p-4 shadow-soft">
            <SignedImage bucket="verification-docs" path={v.ghana_card_image_path} alt="Ghana Card" className="h-72 w-full object-contain" />
            <figcaption className="mt-2 text-sm font-medium">Ghana Card</figcaption>
          </figure>
          <figure className="rounded-3xl bg-white p-4 shadow-soft">
            <SignedImage bucket="verification-docs" path={v.selfie_image_path} alt="Selfie" className="h-72 w-full object-contain" />
            <figcaption className="mt-2 text-sm font-medium">Selfie · consent given {formatDateTime(v.selfie_consent_at)}</figcaption>
          </figure>
        </div>
      </section>

      <section>
        <h2 className="mb-2 font-semibold">Documents</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {[["Proof of address", v.proof_of_address_path], ["Trade certificate", v.trade_certificate_path], ["Reference letter", v.reference_letter_path]].map(([label, path]) => (
            <figure key={label} className="rounded-3xl bg-white p-4 shadow-soft">
              {path ? <SignedImage bucket="verification-docs" path={path} alt={label!} className="h-48 w-full object-contain" /> : <div className="flex h-48 items-center justify-center rounded-lg bg-surface text-sm text-muted-foreground">Not provided</div>}
              <figcaption className="mt-2 text-sm font-medium">{label}</figcaption>
            </figure>
          ))}
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-2">
        <div className="rounded-3xl bg-white p-5 text-sm shadow-soft">
          <h2 className="mb-2 font-semibold">Profile</h2>
          {d.provider.business_name && <p><strong>Business:</strong> {d.provider.business_name}</p>}
          <p><strong>Experience:</strong> {d.provider.years_experience} years</p>
          <p><strong>Base:</strong> {d.provider.base_address}{d.provider.community && `, ${d.provider.community}`} · radius {d.provider.service_radius_km} km</p>
          <p className="mt-2">{d.provider.bio}</p>
        </div>
        <div className="rounded-3xl bg-white p-5 text-sm shadow-soft">
          <h2 className="mb-2 font-semibold">Skills & availability</h2>
          <ul>{d.skills.map((s) => <li key={s.name}>{s.name} – {s.years_in_skill} yrs {s.requires_certificate && !v.trade_certificate_path && <Pill tone="red">needs certificate</Pill>}</li>)}</ul>
          <ul className="mt-2 text-muted-foreground">{d.availability.map((a, i) => <li key={i}>{DAYS[a.day_of_week]} {a.start_time.slice(0, 5)}–{a.end_time.slice(0, 5)}</li>)}</ul>
        </div>
      </section>

      {d.previous.length > 0 && (
        <section className="rounded-3xl bg-white p-5 text-sm shadow-soft">
          <h2 className="mb-2 font-semibold">Previous submissions</h2>
          {d.previous.map((p, i) => <p key={i}>{formatDateTime(p.created_at)} – {p.status}{p.rejection_reason && `: ${p.rejection_reason}`}</p>)}
        </section>
      )}

      <Dialog open={dialog === "approve"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Approve {d.profile.full_name}</DialogTitle><DialogDescription>Choose the trust badge shown to customers.</DialogDescription></DialogHeader>
          <div className="space-y-2">
            {(["certified", "standard"] as const).map((b) => (
              <label key={b} className={`flex min-h-tap cursor-pointer items-center gap-3 rounded-lg border p-3 ${badge === b ? "border-teal bg-teal-50" : ""} ${b === "certified" && !v.trade_certificate_path ? "opacity-50" : ""}`}>
                <input type="radio" name="badge" className="h-5 w-5 accent-teal" checked={badge === b} disabled={b === "certified" && !v.trade_certificate_path} onChange={() => setBadge(b)} />
                <span><strong className="capitalize">{b}</strong><span className="block text-xs text-muted-foreground">{b === "certified" ? "Trade certificate provided" : "Identity verified, reference letter"}</span></span>
              </label>
            ))}
          </div>
          <DialogFooter><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button onClick={() => decide(true)} loading={busy}>Approve</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={dialog === "reject"} onOpenChange={(o) => !o && setDialog(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Reject verification</DialogTitle><DialogDescription>The provider will see this reason and can resubmit.</DialogDescription></DialogHeader>
          <Field label="Reason (required)" htmlFor="reason"><Textarea id="reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Selfie does not match the Ghana Card photo" /></Field>
          <DialogFooter><Button variant="outline" onClick={() => setDialog(null)}>Cancel</Button><Button variant="destructive" onClick={() => decide(false)} loading={busy} disabled={reason.trim().length < 5}>Reject</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
