import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Info, Zap as Urgent } from "lucide-react";
import { toast } from "sonner";
import { supabase, rpc, friendlyError } from "@/lib/supabase";
import { useAuth } from "@/hooks/useAuth";
import { useAsync } from "@/hooks/useAsync";
import type { Category } from "@/lib/types";
import { uploadImage, fileId } from "@/lib/image";
import { cedi, cediRange, cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/select";
import { ComingSoon, Field, PageTitle, Spinner } from "@/components/common";
import { PhotoPicker } from "@/components/PhotoPicker";
import { LocationPicker, type LocationValue } from "@/components/LocationPicker";

type When = "As soon as possible" | "Today" | "specific";
type Errors = Partial<Record<"category" | "description" | "address" | "location" | "when", string>>;

export default function NewRequest() {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { customer, profile } = useAuth();
  const cats = useAsync(async () => {
    const { data, error } = await supabase.from("service_categories").select("*").eq("is_active", true).order("sort_order");
    if (error) throw new Error(error.message);
    return data as Category[];
  }, []);

  const [categoryId, setCategoryId] = useState("");
  const [description, setDescription] = useState("");
  const [steps, setSteps] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [address, setAddress] = useState(customer?.home_address ?? "");
  const [loc, setLoc] = useState<LocationValue>({
    latitude: customer?.latitude ?? null, longitude: customer?.longitude ?? null, area: customer?.community ?? "",
  });
  const [when, setWhen] = useState<When>("As soon as possible");
  const [specific, setSpecific] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    const slug = params.get("category");
    if (slug && cats.data && !categoryId) {
      const c = cats.data.find((x) => x.slug === slug);
      if (c) setCategoryId(c.id);
    }
  }, [params, cats.data, categoryId]);

  const category = useMemo(() => cats.data?.find((c) => c.id === categoryId), [cats.data, categoryId]);
  const suspended = profile?.account_status !== "active";

  function validate(): Errors {
    const e: Errors = {};
    if (!categoryId) e.category = "Choose a service";
    if (description.trim().length < 15) e.description = `Describe the problem in at least 15 characters (${description.trim().length}/15)`;
    if (!address.trim()) e.address = "Enter the address where the work is needed";
    if (loc.latitude == null) e.location = "Use your current location or choose your area";
    if (when === "specific") {
      if (!specific) e.when = "Choose a date and time";
      else if (new Date(specific).getTime() < Date.now() - 60000) e.when = "Choose a time in the future";
    }
    return e;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    const e = validate();
    setErrors(e);
    if (Object.keys(e).length) { toast.error("Please fix the highlighted fields"); return; }
    try {
      setBusy("Finding providers");
      const id = await rpc<string>("create_request", {
        p_category: categoryId,
        p_description: description.trim(),
        p_steps_tried: steps.trim() || null,
        p_address: address.trim(),
        p_area: loc.area || null,
        p_latitude: loc.latitude,
        p_longitude: loc.longitude,
        p_preferred_time: when === "specific" ? new Date(specific).toISOString() : when,
      });
      if (photos.length) {
        setBusy("Uploading photos");
        for (const f of photos) {
          try {
            const path = await uploadImage("request-photos", `${id}/${fileId()}.jpg`, f);
            const { error } = await supabase.from("request_photos").insert({ request_id: id, path });
            if (error) throw new Error(error.message);
          } catch (err) {
            toast.error(`A photo could not be uploaded: ${friendlyError((err as Error).message)}`);
          }
        }
      }
      toast.success("Request created");
      navigate(`/app/requests/${id}`, { replace: true });
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  if (cats.loading) return <Spinner />;

  return (
    <form onSubmit={submit} noValidate className="space-y-5 lg:mx-auto lg:max-w-3xl lg:rounded-4xl lg:bg-white lg:p-10 lg:shadow-soft">
      <PageTitle title="Request a service" subtitle="Tell us what's wrong. Verified providers nearby will be matched to you." />

      <Field label="Service" htmlFor="category" error={errors.category}>
        <NativeSelect id="category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} invalid={!!errors.category}>
          <option value="">Choose a service</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </NativeSelect>
      </Field>

      <Field label="What's the problem?" htmlFor="description" error={errors.description}
        hint="E.g. 'Water is leaking from under the kitchen sink, worse when the tap is on.'">
        <Textarea id="description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={1500} invalid={!!errors.description} />
      </Field>

      <Field label="Steps you've already tried" htmlFor="steps" optional>
        <Textarea id="steps" value={steps} onChange={(e) => setSteps(e.target.value)} maxLength={1000} className="min-h-[64px]" />
      </Field>

      <div className="space-y-1.5">
        <p className="text-sm font-medium">Photos <span className="font-normal text-muted-foreground">(optional, up to 3)</span></p>
        <PhotoPicker files={photos} onChange={setPhotos} max={3} />
      </div>

      <Field label="Address" htmlFor="address" error={errors.address} hint="House number, street, landmark. Only shared after a provider accepts.">
        <Input id="address" value={address} onChange={(e) => setAddress(e.target.value)} autoComplete="street-address" invalid={!!errors.address} />
      </Field>
      <div className="space-y-1.5">
        <p className="text-sm font-medium">Location</p>
        <LocationPicker value={loc} onChange={setLoc} error={errors.location} />
      </div>

      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm font-medium">When do you need it?</legend>
        <div className="grid grid-cols-3 gap-2">
          {(["As soon as possible", "Today", "specific"] as When[]).map((w) => (
            <label key={w} className={cn("flex min-h-tap cursor-pointer items-center justify-center rounded-lg border-2 px-2 text-center text-sm font-medium",
              when === w ? "border-teal bg-teal-50 text-teal-700" : "border-border bg-white")}>
              <input type="radio" name="when" className="sr-only" checked={when === w} onChange={() => setWhen(w)} />
              {w === "specific" ? "Pick a time" : w === "As soon as possible" ? "ASAP" : w}
            </label>
          ))}
        </div>
        {when === "specific" && (
          <Input type="datetime-local" aria-label="Preferred date and time" value={specific} onChange={(e) => setSpecific(e.target.value)} invalid={!!errors.when} />
        )}
        {errors.when && <p className="text-sm text-danger" role="alert">{errors.when}</p>}
        <ComingSoon label={<span className="inline-flex items-center gap-1"><Urgent className="h-3.5 w-3.5" aria-hidden />Urgent requests</span>} />
      </fieldset>

      {category && (
        <div className="rounded-xl border border-amber-100 bg-amber-50 p-4 text-sm text-navy" role="note">
          <p className="flex items-center gap-2 font-semibold text-amber-700"><Info className="h-5 w-5" aria-hidden />Before you submit</p>
          <p className="mt-2">Call-out fee <strong>{cedi(category.callout_fee)}</strong> (paid even if you decline the quote).</p>
          <p>Estimated job cost <strong>{cediRange(category.estimate_min, category.estimate_max)}</strong>.</p>
          <p>Final price is agreed after inspection.</p>
        </div>
      )}

      <Button type="submit" size="lg" className="w-full" loading={!!busy} disabled={suspended}>
        {busy ? `${busy}…` : "Submit request"}
      </Button>
      {suspended && <p className="text-center text-sm text-danger">Your account is suspended, so you can't create requests.</p>}
    </form>
  );
}
