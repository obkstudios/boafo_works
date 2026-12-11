import * as React from "react";
import { cn } from "@/lib/utils";

const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  ({ className, type, invalid, ...props }, ref) => (
    <input
      type={type}
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "flex h-11 w-full rounded-xl border border-line bg-white px-3.5 py-2 text-base text-navy transition-colors placeholder:text-slate-400 hover:border-navy-200/80 focus-visible:border-teal focus-visible:ring-4 focus-visible:ring-teal/10 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-60",
        invalid && "border-danger bg-danger-50/40 focus-visible:ring-danger",
        className,
      )}
      {...props}
    />
  ),
);
Input.displayName = "Input";
export { Input };
