import { useEffect, useState } from "react";
import { LogOut, AlertTriangle, Trash2, Plus, Clock } from "lucide-react";
import { toast } from "sonner";
import { supabase, friendlyError } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useAsync } from "@/hooks/useAsync";
import type { Category } from "@/lib/types";
import { uploadImage, fileId } from "@/lib/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { Avatar, Field, PageTitle, Pill, Rating, Spinner, TrustBadgePill } from "@/components/common";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";
import { PhotoPicker } from "@/components/PhotoPicker";
import { AvailabilityEditor, saveAvailability, type Slot } from "./AvailabilityEditor";

interface Skill { category_id: string; years_in_skill: number; approved: boolean }

export default function ProviderProfilePage() {
  const { profile, provider, session, refresh, signOut } = useAuth();
  const uid = profile!.id;
  const [bio, setBio] = useState(provider?.bio ?? "");
  const [business, setBusiness] = useState(provider?.business_name ?? "");
  const [years, setYears] = useState(String(provider?.years_experience ?? 0));
  const [address, setAddress] = useState(provider?.base_address ?? "");
  const [loc, setLoc] = useState<LocationValue>({ latitude: provider?.latitude ?? null, longitude: provider?.longitude ?? null, area: provider?.community ?? "" });
  const [radius, setRadius] = useState(provider?.service_radius_km ?? 10);
  const [slots, setSlots] = useState<Slot[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const cats = useAsync(async () => ((await supabase.from("service_categories").select("*").eq("is_active", true).order("sort_order")).data ?? []) as Category[], []);
  const skills = useAsync(async () => ((await supabase.from("provider_skills").select("category_id, years_in_skill, approved").eq("provider_id", uid)).data ?? []) as Skill[], [uid]);
  const [newSkill, setNewSkill] = useState("");
  const [newYears, setNewYears] = useState("0");
  const [certFile, setCertFile] = useState<File[]>([]);
  const strikes = useAsync(async () => (await supabase.from("provider_strikes").select("id, reason, created_at").eq("provider_id", uid).order("created_at", { ascending: false })).data ?? [], [uid]);

  useEffect(() => {
    supabase.from("availability_slots").select("day_of_week, start_time, end_time").eq("provider_id", uid).order("day_of_week")
      .then(({ data }) => setSlots((data ?? []).map((s) => ({ day: s.day_of_week, start: s.start_time.slice(0, 5), end: s.end_time.slice(0, 5) }))));
  }, [uid]);

  const newCat = cats.data?.find((c) => c.id === newSkill);
  const owned = new Set((skills.data ?? []).map((s) => s.category_id));

  async function saveProfile() {
    if (bio.trim().length < 20) { toast.error("Write at least 20 characters about your work"); return; }
    if (loc.latitude == null) { toast.error("Set your base location"); return; }
    setBusy("profile");
    const { error } = await supabase.from("provider_profiles").update({
      bio: bio.trim(), business_name: business.trim() || null, years_experience: Number(years) || 0, base_address: address.trim(),
      community: loc.area || null, latitude: loc.latitude, longitude: loc.longitude, service_radius_km: radius,
    }).eq("user_id", uid);
    setBusy(null);
    if (error) toast.error(friendlyError(error.message)); else { toast.success("Profile saved"); refresh(); }
  }

  async function addSkill() {
    if (!newCat) return;
    setBusy("skill");
    try {
      let certificate_path: string | null = null;
      if (newCat.requires_certificate) {
        if (!certFile[0]) { toast.error(`${newCat.name} needs a trade certificate`); return; }
        certificate_path = await uploadImage("verification-docs", `${uid}/certificate-${fileId()}.jpg`, certFile[0]);
      }
      const { error } = await supabase.from("provider_skills").insert({ provider_id: uid, category_id: newCat.id, years_in_skill: Number(newYears) || 0, certificate_path });
      if (error) throw error;
      toast.success(newCat.requires_certificate ? "Skill sent for review" : "Skill added");
      setNewSkill(""); setCertFile([]); setNewYears("0");
      skills.reload();
    } catch (e) { toast.error(friendlyError((e as Error).message)); } finally { setBusy(null); }
  }

  async function removeSkill(categoryId: string) {
    if ((skills.data ?? []).filter((s) => s.approved).length <= 1 && skills.data?.find((s) => s.category_id === categoryId)?.approved) {
      toast.error("Keep at least one skill"); return;
    }
    const { error } = await supabase.from("provider_skills").delete().eq("provider_id", uid).eq("category_id", categoryId);
    if (error) toast.error(friendlyError(error.message)); else { toast.success("Skill removed"); skills.reload(); }
  }

  async function saveSlots() {
    if (slots.some((s) => s.end <= s.start)) { toast.error("End time must be after start time"); return; }
    setBusy("slots");
    try { await saveAvailability(uid, slots); toast.success("Availability saved"); }
    catch (e) { toast.error(friendlyError((e as Error).message)); } finally { setBusy(null); }
  }

  if (!profile || !provider) return <Spinner />;
  const catName = (id: string) => cats.data?.find((c) => c.id === id)?.name ?? "…";

  return (
    <div className="space-y-6">
      <PageTitle title="Profile" />
      <section className="flex items-center gap-3">
        <Avatar name={profile.full_name} size="lg" />
        <div>
          <p className="font-semibold">{profile.full_name}</p>
          <p className="text-sm text-muted-foreground">{session?.user.email}</p>
          <div className="mt-1 flex flex-wrap gap-2"><TrustBadgePill badge={provider.trust_badge} /><Rating avg={provider.rating_avg} count={provider.rating_count} /></div>
        </div>
      </section>

      {provider.strike_count > 0 && (
        <section className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm">
          <p className="flex items-center gap-2 font-semibold text-amber-700"><AlertTriangle className="h-5 w-5" aria-hidden />{provider.strike_count} strike{provider.strike_count > 1 && "s"}</p>
          <p className="mt-1">Strikes from cancelled jobs lower your ranking for 90 days.</p>
          <ul className="mt-2 list-disc pl-5">{(strikes.data as { id: string; reason: string }[] | null)?.map((s) => <li key={s.id}>{s.reason}</li>)}</ul>
        </section>
      )}

      <div className="space-y-6 lg:grid lg:grid-cols-2 lg:items-start lg:gap-8 lg:space-y-0">
      <section className="space-y-4 rounded-3xl bg-white p-5 shadow-soft">
        <h2 className="font-semibold">About you</h2>
        <Field label="Business name" htmlFor="biz" optional><Input id="biz" value={business} onChange={(e) => setBusiness(e.target.value)} /></Field>
        <Field label="Bio" htmlFor="bio"><Textarea id="bio" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={800} /></Field>
        <Field label="Years of experience" htmlFor="yrs"><Input id="yrs" type="number" min={0} max={60} value={years} onChange={(e) => setYears(e.target.value)} /></Field>
        <Field label="Base address" htmlFor="addr"><Input id="addr" value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
        <LocationPicker value={loc} onChange={setLoc} />
        <Field label={`Service radius: ${radius} km`} htmlFor="radius">
          <input id="radius" type="range" min={1} max={50} value={radius} onChange={(e) => setRadius(Number(e.target.value))} className="h-11 w-full accent-teal" />
        </Field>
        <Button className="w-full" onClick={saveProfile} loading={busy === "profile"}>Save profile</Button>
      </section>

      <div className="space-y-6">
      <section className="space-y-3 rounded-3xl bg-white p-5 shadow-soft">
        <h2 className="font-semibold">Skills</h2>
        <ul className="space-y-2">
          {skills.data?.map((s) => (
            <li key={s.category_id} className="flex items-center gap-2 rounded-lg bg-surface p-2 pl-3">
              <span className="flex-1 text-sm font-medium">{catName(s.category_id)} · {s.years_in_skill} yrs</span>
              {!s.approved && <Pill tone="amber"><Clock className="h-3 w-3" aria-hidden />In review</Pill>}
              <Button variant="ghost" size="icon" aria-label={`Remove ${catName(s.category_id)}`} onClick={() => removeSkill(s.category_id)}><Trash2 className="h-5 w-5 text-danger" /></Button>
            </li>
          ))}
        </ul>
        <div className="space-y-2 rounded-lg border border-dashed border-navy-100 p-3">
          <p className="text-sm font-medium">Add a skill</p>
          <NativeSelect aria-label="Skill" value={newSkill} onChange={(e) => setNewSkill(e.target.value)}>
            <option value="">Choose a service</option>
            {cats.data?.filter((c) => !owned.has(c.id)).map((c) => <option key={c.id} value={c.id}>{c.name}{c.requires_certificate ? " (needs review)" : ""}</option>)}
          </NativeSelect>
          {newCat && (
            <>
              <label className="flex items-center gap-2 text-sm">Years in this skill <Input type="number" min={0} max={60} value={newYears} onChange={(e) => setNewYears(e.target.value)} className="w-24" /></label>
              {newCat.requires_certificate && (
                <div className="space-y-1">
                  <p className="text-sm text-amber-700">{newCat.name} needs a trade certificate and admin review before you get offers for it.</p>
                  <PhotoPicker files={certFile} onChange={setCertFile} max={1} label="Certificate" />
                </div>
              )}
              <Button variant="outline" className="w-full" onClick={addSkill} loading={busy === "skill"}><Plus className="h-4 w-4" aria-hidden />Add {newCat.name}</Button>
            </>
          )}
        </div>
      </section>

      <section className="space-y-3 rounded-3xl bg-white p-5 shadow-soft">
        <AvailabilityEditor slots={slots} onChange={setSlots} />
        <Button className="w-full" onClick={saveSlots} loading={busy === "slots"}>Save availability</Button>
      </section>

      </div>
      </div>

      <Button variant="outline" className="w-full lg:hidden" onClick={signOut}><LogOut className="h-4 w-4" aria-hidden />Log out</Button>
    </div>
  );
}
