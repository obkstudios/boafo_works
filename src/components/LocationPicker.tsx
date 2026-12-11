import { useState } from "react";
import { Crosshair, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/select";
import { AREAS, getCurrentPosition, mapsLink } from "@/lib/geo";

export interface LocationValue { latitude: number | null; longitude: number | null; area: string }

/** "Use my current location" with an area list as a fallback when GPS is off. */
export function LocationPicker({ value, onChange, error }: { value: LocationValue; onChange: (v: LocationValue) => void; error?: string | null }) {
  const [busy, setBusy] = useState(false);
  const hasPoint = value.latitude != null && value.longitude != null;

  async function useGps() {
    setBusy(true);
    try {
      const p = await getCurrentPosition();
      onChange({ ...value, latitude: p.latitude, longitude: p.longitude });
      toast.success("Location set");
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" className="w-full" onClick={useGps} loading={busy}>
        <Crosshair className="h-4 w-4" aria-hidden /> Use my current location
      </Button>
      <NativeSelect aria-label="Area" value={AREAS.some((a) => a.name === value.area) ? value.area : ""}
        onChange={(e) => {
          const a = AREAS.find((x) => x.name === e.target.value);
          if (a) onChange({ area: a.name, latitude: hasPoint && value.area === a.name ? value.latitude : a.latitude, longitude: hasPoint && value.area === a.name ? value.longitude : a.longitude });
        }}>
        <option value="">…or choose your area</option>
        {AREAS.map((a) => <option key={a.name} value={a.name}>{a.name}</option>)}
      </NativeSelect>
      {hasPoint ? (
        <p className="flex items-center gap-1.5 text-sm text-teal-700">
          <CheckCircle2 className="h-4 w-4" aria-hidden /> Location set ·{" "}
          <a className="underline" href={mapsLink(value.latitude!, value.longitude!)} target="_blank" rel="noreferrer">check on map</a>
        </p>
      ) : (
        <p className={error ? "text-sm text-danger" : "text-xs text-muted-foreground"} role={error ? "alert" : undefined}>
          {error ?? "We use this to find providers near you."}
        </p>
      )}
    </div>
  );
}
