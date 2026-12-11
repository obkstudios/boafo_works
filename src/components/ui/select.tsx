import * as React from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

/** Native select: fastest and most accessible on low-end Android. */
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  ({ className, invalid, children, ...props }, ref) => (
    <div className="relative">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(
          "h-11 w-full appearance-none rounded-xl border border-line bg-white pl-3.5 pr-10 text-base text-navy hover:border-navy-200/80",
          invalid && "border-danger bg-danger-50/40",
          className,
        )}
        {...props}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-3.5 h-5 w-5 text-navy-300" aria-hidden />
    </div>
  ),
);
NativeSelect.displayName = "NativeSelect";
