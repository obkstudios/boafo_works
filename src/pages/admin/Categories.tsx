import { useState } from "react";
import { Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { supabase, friendlyError } from "@/lib/supabase";
import { useAsync } from "@/hooks/useAsync";
import type { Category } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { CategoryIcon, ICON_NAMES } from "@/components/CategoryIcon";
import { ErrorBox, PageTitle, Spinner } from "@/components/common";

type Draft = Omit<Category, "id"> & { id?: string };
const blank: Draft = { slug: "", name: "", description: "", icon: "wrench", callout_fee: 50, estimate_min: 100, estimate_max: 500, requires_certificate: false, is_active: true, sort_order: 100 };

export default function Categories() {
  const { data, error, loading, reload, setData } = useAsync(async () => {
    const { data, error } = await supabase.from("service_categories").select("*").order("sort_order");
    if (error) throw new Error(error.message);
    return data as Draft[];
  }, []);
  const [saving, setSaving] = useState<string | null>(null);

  const update = (i: number, patch: Partial<Draft>) => setData((prev) => prev!.map((c, j) => (j === i ? { ...c, ...patch } : c)));

  async function save(i: number) {
    const c = data![i]!;
    if (!c.name.trim()) return toast.error("Name is required");
    if (!/^[a-z0-9-]+$/.test(c.slug)) return toast.error("Slug: lowercase letters, numbers and dashes only");
    if (Number(c.estimate_max) < Number(c.estimate_min)) return toast.error("Estimate max must be at least the min");
    setSaving(c.id ?? `new-${i}`);
    const row = {
      slug: c.slug, name: c.name.trim(), description: c.description?.trim() || null, icon: c.icon, callout_fee: Number(c.callout_fee),
      estimate_min: Number(c.estimate_min), estimate_max: Number(c.estimate_max), requires_certificate: c.requires_certificate,
      is_active: c.is_active, sort_order: Number(c.sort_order),
    };
    const { error } = c.id ? await supabase.from("service_categories").update(row).eq("id", c.id) : await supabase.from("service_categories").insert(row);
    setSaving(null);
    if (error) toast.error(friendlyError(error.message)); else { toast.success(`${c.name} saved – applies to new requests`); reload(); }
  }

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? "Could not load"} onRetry={reload} />;

  return (
    <div>
      <PageTitle title="Categories & pricing" subtitle="Changes apply to new requests only. Existing requests keep the fee they were created with."
        action={<Button onClick={() => setData([...data, { ...blank }])}><Plus className="h-4 w-4" aria-hidden />Add category</Button>} />
      <div className="overflow-x-auto rounded-3xl bg-white shadow-soft">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="bg-surface text-left text-xs uppercase text-muted-foreground">
            <tr>
              <th className="p-3">Icon</th><th className="p-3">Name / slug</th><th className="p-3">Description</th>
              <th className="p-3">Call-out GH₵</th><th className="p-3">Est. min</th><th className="p-3">Est. max</th>
              <th className="p-3">Cert. required</th><th className="p-3">Active</th><th className="p-3">Order</th><th className="p-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {data.map((c, i) => (
              <tr key={c.id ?? `new-${i}`} className="align-top">
                <td className="p-2">
                  <div className="flex items-center gap-2"><CategoryIcon name={c.icon} className="h-5 w-5 text-teal" />
                    <NativeSelect aria-label="Icon" value={c.icon} onChange={(e) => update(i, { icon: e.target.value })} className="w-32">{ICON_NAMES.map((n) => <option key={n}>{n}</option>)}</NativeSelect>
                  </div>
                </td>
                <td className="space-y-1 p-2">
                  <Input aria-label="Name" value={c.name} onChange={(e) => update(i, { name: e.target.value })} />
                  <Input aria-label="Slug" value={c.slug} onChange={(e) => update(i, { slug: e.target.value })} disabled={!!c.id} className="text-xs" />
                </td>
                <td className="p-2"><Input aria-label="Description" value={c.description ?? ""} onChange={(e) => update(i, { description: e.target.value })} /></td>
                <td className="p-2"><Input aria-label="Call-out fee" type="number" min={0} value={c.callout_fee} onChange={(e) => update(i, { callout_fee: Number(e.target.value) })} className="w-24" /></td>
                <td className="p-2"><Input aria-label="Estimate min" type="number" min={0} value={c.estimate_min} onChange={(e) => update(i, { estimate_min: Number(e.target.value) })} className="w-24" /></td>
                <td className="p-2"><Input aria-label="Estimate max" type="number" min={0} value={c.estimate_max} onChange={(e) => update(i, { estimate_max: Number(e.target.value) })} className="w-24" /></td>
                <td className="p-2"><Switch aria-label="Certificate required" checked={c.requires_certificate} onCheckedChange={(v) => update(i, { requires_certificate: v })} /></td>
                <td className="p-2"><Switch aria-label="Active" checked={c.is_active} onCheckedChange={(v) => update(i, { is_active: v })} /></td>
                <td className="p-2"><Input aria-label="Sort order" type="number" value={c.sort_order} onChange={(e) => update(i, { sort_order: Number(e.target.value) })} className="w-20" /></td>
                <td className="p-2"><Button size="sm" onClick={() => save(i)} loading={saving === (c.id ?? `new-${i}`)}><Save className="h-4 w-4" aria-hidden />Save</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
