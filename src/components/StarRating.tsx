import { Star } from "lucide-react";
import { cn } from "@/lib/utils";

export function StarRating({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex gap-1" role="radiogroup" aria-label="Rating">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" role="radio" aria-checked={value === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
          onClick={() => onChange(n)} className="flex h-11 w-11 items-center justify-center rounded-lg hover:bg-amber-50">
          <Star className={cn("h-7 w-7", n <= value ? "fill-amber text-amber" : "text-slate-300")} aria-hidden />
        </button>
      ))}
    </div>
  );
}
