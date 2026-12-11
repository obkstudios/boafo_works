import { useState, type FormEvent } from "react";
import { Heart, LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase, rpc, friendlyError } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useAsync } from "@/hooks/useAsync";
import type { ProviderPublic } from "@/lib/types";
import { displayPhone, normalizeGhanaPhone, PHONE_HINT } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Avatar, ComingSoon, EmptyState, Field, PageTitle, Rating, Spinner, TrustBadgePill } from "@/components/common";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";

export default function CustomerProfile() {
  const { profile, customer, session, refresh, signOut } = useAuth();
  const [name, setName] = useState(profile?.full_name ?? "");
  const [phone, setPhone] = useState(profile ? displayPhone(profile.phone) : "");
  const [address, setAddress] = useState(customer?.home_address ?? "");
  const [loc, setLoc] = useState<LocationValue>({ latitude: customer?.latitude ?? null, longitude: customer?.longitude ?? null, area: customer?.community ?? "" });
  const [errors, setErrors] = useState<{ name?: string; phone?: string }>({});
  const [busy, setBusy] = useState(false);

  const favs = useAsync(async () => {
    const { data, error } = await supabase.from("favourite_providers").select("provider_id").eq("customer_id", session!.user.id);
    if (error) throw new Error(error.message);
    if (!data.length) return [] as ProviderPublic[];
    return rpc<ProviderPublic[]>("provider_public", { p_ids: data.map((f) => f.provider_id) });
  }, [session?.user.id]);

  async function save(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    if (name.trim().length < 2) errs.name = "Enter your full name";
    const normalized = normalizeGhanaPhone(phone);
    if (!normalized) errs.phone = PHONE_HINT;
    setErrors(errs);
    if (Object.keys(errs).length || !profile) return;
    setBusy(true);
    try {
      if (normalized !== profile.phone) {
        const { data: ok } = await supabase.rpc("phone_available", { p_phone: normalized });
        if (!ok) { setErrors({ phone: "This phone number is already used by another account" }); return; }
      }
      const r1 = await supabase.from("profiles").update({ full_name: name.trim(), phone: normalized }).eq("id", profile.id);
      if (r1.error) throw r1.error;
      const r2 = await supabase.from("customer_profiles").update({
        home_address: address.trim() || null, community: loc.area || null, latitude: loc.latitude, longitude: loc.longitude,
      }).eq("user_id", profile.id);
      if (r2.error) throw r2.error;
      await refresh();
      toast.success("Profile saved");
    } catch (err) {
      toast.error(friendlyError((err as Error).message));
    } finally { setBusy(false); }
  }

  async function removeFav(id: string) {
    const { error } = await supabase.from("favourite_providers").delete().eq("customer_id", session!.user.id).eq("provider_id", id);
    if (error) toast.error(friendlyError(error.message)); else { toast.success("Removed from favourites"); favs.reload(); }
  }

  if (!profile) return <Spinner />;

  return (
    <div className="space-y-6">
      <PageTitle title="Profile" />
      <div className="flex items-center gap-3">
        <Avatar name={profile.full_name} size="lg" />
        <div>
          <p className="font-semibold">{profile.full_name}</p>
          <p className="text-sm text-muted-foreground">{session?.user.email}</p>
          {customer && <Rating avg={customer.rating_avg} count={customer.rating_count} />}
        </div>
      </div>

      <div className="space-y-6 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-start lg:gap-8 lg:space-y-0">
      <form onSubmit={save} noValidate className="space-y-4 rounded-3xl bg-white p-5 shadow-soft">
        <Field label="Full name" htmlFor="name" error={errors.name}>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} invalid={!!errors.name} />
        </Field>
        <Field label="Phone number" htmlFor="phone" error={errors.phone} hint="Private – never shown to providers.">
          <Input id="phone" type="tel" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} invalid={!!errors.phone} />
        </Field>
        <Field label="Home address" htmlFor="addr" hint="Pre-filled on new requests.">
          <Input id="addr" value={address} onChange={(e) => setAddress(e.target.value)} />
        </Field>
        <div className="space-y-1.5">
          <p className="text-sm font-medium">Home location</p>
          <LocationPicker value={loc} onChange={setLoc} />
        </div>
        <Button type="submit" className="w-full" loading={busy}>Save changes</Button>
      </form>

      <section aria-labelledby="fav-h">
        <h2 id="fav-h" className="mb-2 flex items-center gap-2 font-semibold"><Heart className="h-5 w-5 text-danger" aria-hidden />Favourite providers</h2>
        {favs.loading ? <Spinner /> : !favs.data?.length ? (
          <EmptyState icon={Heart} title="No favourites yet" text="After a job, tap 'Add to favourites' to book the same provider again." />
        ) : (
          <ul className="space-y-2">
            {favs.data.map((p) => (
              <li key={p.id} className="flex items-center gap-3 rounded-3xl bg-white p-4 shadow-soft">
                <Avatar name={p.full_name} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{p.full_name}</p>
                  <div className="flex flex-wrap gap-2"><TrustBadgePill badge={p.trust_badge} /><Rating avg={p.rating_avg} count={p.rating_count} /></div>
                </div>
                <Button variant="ghost" size="icon" aria-label={`Remove ${p.full_name} from favourites`} onClick={() => removeFav(p.id)}>
                  <Trash2 className="h-5 w-5 text-danger" />
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>

      </div>

      <div className="flex flex-wrap gap-2"><ComingSoon label="Warranty claims" /><ComingSoon label="SMS alerts" /></div>
      <Button variant="outline" className="w-full lg:hidden" onClick={signOut}><LogOut className="h-4 w-4" aria-hidden />Log out</Button>
    </div>
  );
}
