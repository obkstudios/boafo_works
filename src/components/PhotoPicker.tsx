import { useEffect, useMemo } from "react";
import { Camera, X } from "lucide-react";
import { toast } from "sonner";
import { validateImage } from "@/lib/image";

export function PhotoPicker({ files, onChange, max = 3, capture, label = "Add photo" }: {
  files: File[]; onChange: (f: File[]) => void; max?: number; capture?: "user" | "environment"; label?: string;
}) {
  const previews = useMemo(() => files.map((f) => URL.createObjectURL(f)), [files]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  function add(list: FileList | null) {
    if (!list) return;
    const next = [...files];
    for (const f of Array.from(list)) {
      const err = validateImage(f);
      if (err) { toast.error(err); continue; }
      if (next.length >= max) { toast.error(`You can add up to ${max} photo${max > 1 ? "s" : ""}`); break; }
      next.push(f);
    }
    onChange(next);
  }

  return (
    <div className="flex flex-wrap gap-2">
      {previews.map((src, i) => (
        <div key={src} className="relative h-20 w-20">
          <img src={src} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-lg object-cover" />
          <button type="button" onClick={() => onChange(files.filter((_, j) => j !== i))}
            className="absolute -right-2 -top-2 flex h-7 w-7 items-center justify-center rounded-full bg-danger text-white shadow" aria-label={`Remove photo ${i + 1}`}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
      {files.length < max && (
        <label className="flex h-20 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-navy-100 bg-white text-xs text-navy hover:bg-surface">
          <Camera className="h-5 w-5" aria-hidden />
          {label}
          <input type="file" accept="image/jpeg,image/png" capture={capture} multiple={max > 1 && !capture} className="sr-only"
            onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
        </label>
      )}
    </div>
  );
}
