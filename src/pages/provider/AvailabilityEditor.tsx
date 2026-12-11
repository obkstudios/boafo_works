import { Plus, Trash2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";

export interface Slot { day: number; start: string; end: string }
export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function AvailabilityEditor({ slots, onChange }: { slots: Slot[]; onChange: (s: Slot[]) => void }) {
  const set = (i: number, patch: Partial<Slot>) => onChange(slots.map((s, j) => (j === i ? { ...s, ...patch } : s)));
  return (
    <div className="space-y-2">
      <p className="text-sm font-medium">Weekly availability</p>
      {slots.map((s, i) => (
        <div key={i} className="flex items-center gap-2">
          <NativeSelect aria-label="Day" value={s.day} onChange={(e) => set(i, { day: Number(e.target.value) })} className="w-[120px]">
            {DAYS.map((d, n) => <option key={d} value={n}>{d.slice(0, 3)}</option>)}
          </NativeSelect>
          <Input type="time" aria-label="From" value={s.start} onChange={(e) => set(i, { start: e.target.value })} className="px-2" />
          <Input type="time" aria-label="To" value={s.end} onChange={(e) => set(i, { end: e.target.value })} className="px-2" />
          <Button type="button" variant="ghost" size="icon" aria-label="Remove" onClick={() => onChange(slots.filter((_, j) => j !== i))}>
            <Trash2 className="h-5 w-5 text-danger" />
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" className="w-full" onClick={() => onChange([...slots, { day: 1, start: "08:00", end: "17:00" }])}>
        <Plus className="h-4 w-4" aria-hidden />Add time slot
      </Button>
    </div>
  );
}

export async function saveAvailability(uid: string, slots: Slot[]) {
  const del = await supabase.from("availability_slots").delete().eq("provider_id", uid);
  if (del.error) throw del.error;
  if (!slots.length) return;
  const ins = await supabase.from("availability_slots").insert(
    slots.map((s) => ({ provider_id: uid, day_of_week: s.day, start_time: s.start, end_time: s.end })),
  );
  if (ins.error) throw ins.error;
}
