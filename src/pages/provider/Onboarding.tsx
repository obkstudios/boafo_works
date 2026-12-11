import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Check, Clock, LogOut, ShieldAlert, FileCheck2, ChevronLeft } from "lucide-react";
import { toast } from "sonner";
import { supabase, rpc, friendlyError } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useAsync } from "@/hooks/useAsync";
import type { Category } from "@/lib/types";
import { uploadImage, fileId } from "@/lib/image";
import { GHANA_CARD_RE, cn, formatDateTime } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Logo } from "@/components/Layouts";
import { NotificationBell } from "@/components/NotificationBell";
import { ErrorBox, Field, Spinner } from "@/components/common";
import { PhotoPicker } from "@/components/PhotoPicker";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";
import { SignedImage } from "@/components/SignedImage";
import { AvailabilityEditor, type Slot, saveAvailability } from "./AvailabilityEditor";

const STEPS = ["Profile", "Skills", "Availability", "Documents", "Selfie", "Submit"];

interface Verification {
  id: string; status: string; rejection_reason: string | null; created_at: string; ghana_card_number: string;
  ghana_card_image_path: string; selfie_image_path: string; proof_of_address_path: string;
  trade_certificate_path: string | null; reference_letter_path: string | null;
}

export default function Onboarding() {
  const { provider, profile, refresh, signOut } = useAuth();
  const latest = useAsync(async () => {
    const { data } = await supabase.from("verifications").select("*").eq("provider_id", profile!.id)
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    return data as Verification | null;
  }, [profile?.id, provider?.verification_status]);
  const [resubmitting, setResubmitting] = useState(false);

  if (!provider || !profile) return <Spinner />;
  if (provider.verification_status === "approved") return <Navigate to="/pro" replace />;

  const header = (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between bg-navy px-4">
      <Logo light />
      <div className="flex items-center"><NotificationBell /><button onClick={signOut} className="flex h-11 w-11 items-center justify-center text-white" aria-label="Log out"><LogOut className="h-5 w-5" /></button></div>
    </header>
  );

  let body;
  if (provider.verification_status === "pending") body = <PendingScreen v={latest.data} loading={latest.loading} />;
  else if (provider.verification_status === "rejected" && !resubmitting)
    body = (
      <div className="space-y-4">
        <div className="rounded-xl border border-danger-100 bg-danger-50 p-4">
          <p className="flex items-center gap-2 font-semibold text-danger-700"><ShieldAlert className="h-5 w-5" aria-hidden />Verification not approved</p>
          <p className="mt-2 text-sm">Reason: {latest.data?.rejection_reason ?? "Not given"}</p>
        </div>
        <Button size="lg" className="w-full" onClick={() => setResubmitting(true)}>Fix and resubmit</Button>
      </div>
    );
  else body = <Wizard onSubmitted={async () => { await refresh(); latest.reload(); setResubmitting(false); }} />;

  return (
    <div className="min-h-screen bg-canvas">
      {header}
      <main className="mx-auto max-w-lg px-4 py-4 pb-12 lg:max-w-3xl lg:py-10">{body}</main>
    </div>
  );
}

function PendingScreen({ v, loading }: { v: Verification | null; loading: boolean }) {
  if (loading) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="rounded-3xl bg-white p-6 text-center shadow-soft">
        <Clock className="mx-auto h-10 w-10 text-amber" aria-hidden />
        <h1 className="mt-2 text-xl font-bold">Pending review</h1>
        <p className="mt-1 text-sm text-muted-foreground">Our team is checking your documents. You can go online and receive jobs once you're approved. We'll notify you here and by email.</p>
      </div>
      {v && (
        <section className="rounded-3xl bg-white p-5 shadow-soft">
          <h2 className="font-semibold">What you submitted</h2>
          <p className="text-xs text-muted-foreground">{formatDateTime(v.created_at)}</p>
          <ul className="mt-3 space-y-2 text-sm">
            {[
              ["Ghana Card number", v.ghana_card_number],
              ["Ghana Card photo", "Uploaded"],
              ["Selfie", "Uploaded"],
              ["Proof of address", "Uploaded"],
              ["Trade certificate", v.trade_certificate_path ? "Uploaded" : "Not provided"],
              ["Reference letter", v.reference_letter_path ? "Uploaded" : "Not provided"],
            ].map(([k, val]) => (
              <li key={k} className="flex justify-between gap-2"><span>{k}</span><span className="font-medium">{val}</span></li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            <SignedImage bucket="verification-docs" path={v.ghana_card_image_path} alt="Your Ghana Card" className="h-20 w-28" />
            <SignedImage bucket="verification-docs" path={v.selfie_image_path} alt="Your selfie" className="h-20 w-20" />
          </div>
        </section>
      )}
    </div>
  );
}

function Wizard({ onSubmitted }: { onSubmitted: () => Promise<void> }) {
  const { provider, profile, refresh } = useAuth();
  const uid = profile!.id;
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);

  // Step 1
  const [business, setBusiness] = useState(provider?.business_name ?? "");
  const [bio, setBio] = useState(provider?.bio ?? "");
  const [years, setYears] = useState(provider?.years_experience?.toString() ?? "");
  const [address, setAddress] = useState(provider?.base_address ?? "");
  const [loc, setLoc] = useState<LocationValue>({ latitude: provider?.latitude ?? null, longitude: provider?.longitude ?? null, area: provider?.community ?? "" });
  const [radius, setRadius] = useState(provider?.service_radius_km ?? 10);
  // Step 2
  const cats = useAsync(async () => {
    const { data } = await supabase.from("service_categories").select("*").eq("is_active", true).order("sort_order");
    return (data ?? []) as Category[];
  }, []);
  const [skills, setSkills] = useState<Record<string, string>>({}); // category_id -> years
  // Step 3
  const [slots, setSlots] = useState<Slot[]>([]);
  // Step 4/5
  const [card, setCard] = useState("");
  const [cardPhoto, setCardPhoto] = useState<File[]>([]);
  const [proof, setProof] = useState<File[]>([]);
  const [cert, setCert] = useState<File[]>([]);
  const [reference, setReference] = useState<File[]>([]);
  const [selfie, setSelfie] = useState<File[]>([]);
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    supabase.from("provider_skills").select("category_id, years_in_skill").eq("provider_id", uid).then(({ data }) => {
      if (data?.length) setSkills(Object.fromEntries(data.map((s) => [s.category_id, String(s.years_in_skill)])));
    });
    supabase.from("availability_slots").select("day_of_week, start_time, end_time").eq("provider_id", uid).then(({ data }) => {
      if (data?.length) setSlots(data.map((s) => ({ day: s.day_of_week, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) })));
      else setSlots([1, 2, 3, 4, 5, 6].map((d) => ({ day: d, start: "08:00", end: "17:00" })));
    });
  }, [uid]);

  const needsCert = useMemo(
    () => (cats.data ?? []).filter((c) => c.requires_certificate && skills[c.id] !== undefined),
    [cats.data, skills],
  );

  async function next() {
    const e: Record<string, string> = {};
    setBusy(true);
    try {
      if (step === 0) {
        if (bio.trim().length < 20) e.bio = "Write at least 20 characters about your work";
        const y = Number(years);
        if (years === "" || !Number.isInteger(y) || y < 0 || y > 60) e.years = "Enter whole years between 0 and 60";
        if (!address.trim()) e.address = "Enter your base address";
        if (loc.latitude == null) e.location = "Use your current location or choose your area";
        setErrors(e);
        if (Object.keys(e).length) return;
        const { error } = await supabase.from("provider_profiles").update({
          business_name: business.trim() || null, bio: bio.trim(), years_experience: y, base_address: address.trim(),
          community: loc.area || null, latitude: loc.latitude, longitude: loc.longitude, service_radius_km: radius,
        }).eq("user_id", uid);
        if (error) throw error;
      }
      if (step === 1) {
        const chosen = Object.entries(skills);
        if (!chosen.length) e.skills = "Choose at least one service you offer";
        for (const [, y] of chosen) if (y === "" || Number(y) < 0 || Number(y) > 60) e.skills = "Enter years for each skill (0–60)";
        setErrors(e);
        if (Object.keys(e).length) return;
        const del = await supabase.from("provider_skills").delete().eq("provider_id", uid);
        if (del.error) throw del.error;
        const ins = await supabase.from("provider_skills").insert(chosen.map(([category_id, y]) => ({ provider_id: uid, category_id, years_in_skill: Number(y) })));
        if (ins.error) throw ins.error;
      }
      if (step === 2) {
        if (!slots.length) e.slots = "Add at least one day you are available";
        if (slots.some((s) => s.end <= s.start)) e.slots = "End time must be after start time";
        setErrors(e);
        if (Object.keys(e).length) return;
        await saveAvailability(uid, slots);
      }
      if (step === 3) {
        if (!GHANA_CARD_RE.test(card.trim().toUpperCase())) e.card = "Format: GHA-123456789-0";
        if (!cardPhoto.length) e.cardPhoto = "Add a clear photo of your Ghana Card";
        if (!proof.length) e.proof = "Add proof of address (e.g. utility bill)";
        if (needsCert.length && !cert.length) e.cert = `${needsCert.map((c) => c.name).join(", ")} require a trade certificate`;
        if (!cert.length && !reference.length) e.cert = "Add a trade certificate or a reference letter";
        setErrors(e);
        if (Object.keys(e).length) return;
      }
      if (step === 4) {
        if (!selfie.length) e.selfie = "Take a selfie";
        if (!consent) e.consent = "Please tick the consent box";
        setErrors(e);
        if (Object.keys(e).length) return;
      }
      setErrors({});
      setStep((s) => s + 1);
      window.scrollTo(0, 0);
    } catch (err) {
      toast.error(friendlyError((err as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    setBusy(true);
    try {
      const up = (f: File, kind: string) => uploadImage("verification-docs", `${uid}/${kind}-${fileId()}.jpg`, f);
      const [cardPath, proofPath, selfiePath] = await Promise.all([up(cardPhoto[0]!, "ghana-card"), up(proof[0]!, "address"), up(selfie[0]!, "selfie")]);
      const certPath = cert[0] ? await up(cert[0], "certificate") : null;
      const refPath = reference[0] ? await up(reference[0], "reference") : null;
      await rpc("submit_verification", {
        p_ghana_card_number: card.trim().toUpperCase(), p_ghana_card_image_path: cardPath, p_selfie_image_path: selfiePath,
        p_selfie_consent: consent, p_proof_of_address_path: proofPath, p_trade_certificate_path: certPath, p_reference_letter_path: refPath,
      });
      toast.success("Submitted for review");
      await refresh();
      await onSubmitted();
    } catch (err) {
      const msg = (err as Error).message;
      toast.error(msg);
      if (/Ghana Card/i.test(msg)) { setErrors({ card: msg }); setStep(3); }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <h1 className="text-xl font-bold">Become a verified provider</h1>
      <ol className="mt-3 flex gap-1" aria-label="Steps">
        {STEPS.map((s, i) => (
          <li key={s} className="flex-1" aria-current={i === step ? "step" : undefined}>
            <div className={cn("h-1.5 rounded-full", i <= step ? "bg-teal" : "bg-navy-100")} />
            <span className={cn("mt-1 block truncate text-[11px]", i === step ? "font-semibold text-teal-700" : "text-muted-foreground")}>{s}</span>
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-muted-foreground">Step {step + 1} of {STEPS.length}: {STEPS[step]}</p>

      <div className="mt-4 space-y-4 rounded-3xl bg-white p-5 shadow-soft lg:p-8">
        {step === 0 && (
          <>
            <Field label="Business name" htmlFor="biz" optional><Input id="biz" value={business} onChange={(e) => setBusiness(e.target.value)} /></Field>
            <Field label="About your work" htmlFor="bio" error={errors.bio} hint="What you do, your experience, areas you cover.">
              <Textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={800} invalid={!!errors.bio} />
            </Field>
            <Field label="Years of experience" htmlFor="years" error={errors.years}>
              <Input id="years" type="number" inputMode="numeric" min={0} max={60} value={years} onChange={(e) => setYears(e.target.value)} invalid={!!errors.years} />
            </Field>
            <Field label="Base address" htmlFor="addr" error={errors.address} hint="Where you usually start from. Not shown to customers.">
              <Input id="addr" value={address} onChange={(e) => setAddress(e.target.value)} invalid={!!errors.address} />
            </Field>
            <div className="space-y-1.5"><p className="text-sm font-medium">Base location</p><LocationPicker value={loc} onChange={setLoc} error={errors.location} /></div>
            <Field label={`Service radius: ${radius} km`} htmlFor="radius" hint="How far you're willing to travel (1–50 km).">
              <input id="radius" type="range" min={1} max={50} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="h-11 w-full accent-teal" />
            </Field>
          </>
        )}

        {step === 1 && (
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Which services do you offer?</legend>
            {cats.loading ? <Spinner /> : (
              <ul className="space-y-2">
                {cats.data?.map((c) => {
                  const on = skills[c.id] !== undefined;
                  return (
                    <li key={c.id} className={cn("rounded-lg border p-3", on ? "border-teal bg-teal-50" : "border-border")}>
                      <label className="flex min-h-tap cursor-pointer items-center gap-3">
                        <input type="checkbox" className="h-5 w-5 accent-teal" checked={on}
                          onChange={() => setSkills((s) => { const n = { ...s }; if (on) delete n[c.id]; else n[c.id] = years || "0"; return n; })} />
                        <span className="flex-1 font-medium">{c.name}{c.requires_certificate && <span className="block text-xs font-normal text-amber-700">Trade certificate required</span>}</span>
                      </label>
                      {on && (
                        <label className="mt-2 flex items-center gap-2 text-sm">Years in this skill
                          <Input type="number" inputMode="numeric" min={0} max={60} className="w-24" value={skills[c.id]}
                            onChange={(e) => setSkills((s) => ({ ...s, [c.id]: e.target.value }))} />
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            {errors.skills && <p className="mt-2 text-sm text-danger" role="alert">{errors.skills}</p>}
          </fieldset>
        )}

        {step === 2 && (
          <>
            <AvailabilityEditor slots={slots} onChange={setSlots} />
            {errors.slots && <p className="text-sm text-danger" role="alert">{errors.slots}</p>}
          </>
        )}

        {step === 3 && (
          <>
            <Field label="Ghana Card number" htmlFor="card" error={errors.card} hint="Format: GHA-123456789-0">
              <Input id="card" value={card} onChange={(e) => setCard(e.target.value.toUpperCase())} placeholder="GHA-123456789-0" autoCapitalize="characters" invalid={!!errors.card} />
            </Field>
            <DocField label="Photo of your Ghana Card" error={errors.cardPhoto}><PhotoPicker files={cardPhoto} onChange={setCardPhoto} max={1} capture="environment" label="Add" /></DocField>
            <DocField label="Proof of address" hint="Utility bill, tenancy agreement or similar." error={errors.proof}><PhotoPicker files={proof} onChange={setProof} max={1} label="Add" /></DocField>
            <DocField label={`Trade certificate${needsCert.length ? " (required)" : ""}`} hint={needsCert.length ? `Required for ${needsCert.map((c) => c.name).join(", ")}.` : "Gives you the Certified badge."} error={errors.cert}>
              <PhotoPicker files={cert} onChange={setCert} max={1} label="Add" />
            </DocField>
            <DocField label="Reference letter" hint="From a past employer, client or assembly member. Needed if you have no certificate."><PhotoPicker files={reference} onChange={setReference} max={1} label="Add" /></DocField>
          </>
        )}

        {step === 4 && (
          <>
            <p className="text-sm">Take a clear selfie in good light, facing the camera. Our team compares it with your Ghana Card photo.</p>
            <PhotoPicker files={selfie} onChange={setSelfie} max={1} capture="user" label="Selfie" />
            {errors.selfie && <p className="text-sm text-danger" role="alert">{errors.selfie}</p>}
            <label className="flex min-h-tap cursor-pointer items-start gap-3 rounded-lg bg-surface p-3">
              <input type="checkbox" className="mt-0.5 h-5 w-5 accent-teal" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span className="text-sm">I consent to my photo being used only to verify my identity.</span>
            </label>
            {errors.consent && <p className="text-sm text-danger" role="alert">{errors.consent}</p>}
          </>
        )}

        {step === 5 && (
          <div className="space-y-2 text-sm">
            <p className="flex items-center gap-2 font-semibold"><FileCheck2 className="h-5 w-5 text-teal" aria-hidden />Ready to submit</p>
            <ul className="space-y-1">
              {["Profile and location", `${Object.keys(skills).length} skill(s)`, `${slots.length} availability slot(s)`, `Ghana Card ${card.trim().toUpperCase()}`,
                "Ghana Card photo, proof of address", cert.length ? "Trade certificate" : "Reference letter", "Selfie with consent"].map((x) => (
                <li key={x} className="flex items-center gap-2"><Check className="h-4 w-4 text-teal" aria-hidden />{x}</li>
              ))}
            </ul>
            <p className="text-muted-foreground">Photos are compressed and stored privately. Only you and Boafo admins can see them.</p>
          </div>
        )}
      </div>

      <div className="mt-4 flex gap-2">
        {step > 0 && <Button variant="outline" onClick={() => setStep(step - 1)} disabled={busy}><ChevronLeft className="h-4 w-4" aria-hidden />Back</Button>}
        {step < 5 ? (
          <Button className="flex-1" onClick={next} loading={busy}>Continue</Button>
        ) : (
          <Button className="flex-1" size="lg" onClick={submit} loading={busy}>{busy ? "Uploading…" : "Submit for review"}</Button>
        )}
      </div>
      {cats.error && <ErrorBox message={cats.error} />}
    </div>
  );
}

function DocField({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-sm font-medium">{label}</p>
      {children}
      {error ? <p className="text-sm text-danger" role="alert">{error}</p> : hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
}
