import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-[15px] font-medium tracking-[-0.01em] transition-colors disabled:pointer-events-none disabled:opacity-50 min-h-tap",
  {
    variants: {
      variant: {
        default: "bg-teal text-white shadow-[inset_0_1px_0_rgba(255,255,255,.12),0_1px_2px_rgba(20,40,63,.16)] hover:bg-teal-700",
        destructive: "bg-danger text-white shadow-[0_1px_2px_rgba(20,40,63,.16)] hover:bg-danger-700",
        outline: "bg-white text-ink shadow-soft hover:bg-canvas",
        secondary: "bg-navy-50 text-ink hover:bg-navy-100",
        ghost: "text-navy hover:bg-navy-50",
        warning: "bg-amber text-white shadow-[0_1px_2px_rgba(20,40,63,.16)] hover:bg-amber-700",
        light: "bg-white text-ink shadow-[0_1px_2px_rgba(20,40,63,.2)] hover:bg-canvas",
        link: "text-teal underline-offset-4 hover:underline min-h-0",
      },
      size: {
        default: "h-11 px-5",
        sm: "h-11 px-3.5 text-sm",
        lg: "h-12 px-6 text-[15px]",
        icon: "h-11 w-11",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, loading = false, children, disabled, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp className={cn(buttonVariants({ variant, size, className }))} ref={ref} disabled={disabled || loading} {...props}>
        {asChild ? children : (<>{loading && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{children}</>)}
      </Comp>
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
