import * as React from "react";
import { cn } from "@/lib/utils";

const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  ({ className, invalid, ...props }, ref) => (
    <textarea
      ref={ref}
      aria-invalid={invalid || undefined}
      className={cn(
        "flex min-h-[104px] w-full rounded-xl border border-line bg-white px-3.5 py-3 text-base text-navy transition-colors placeholder:text-slate-400 hover:border-navy-200/80 focus-visible:border-teal focus-visible:ring-4 focus-visible:ring-teal/10 focus-visible:ring-offset-0",
        invalid && "border-danger bg-danger-50/40",
        className,
      )}
      {...props}
    />
  ),
);
Textarea.displayName = "Textarea";
export { Textarea };
