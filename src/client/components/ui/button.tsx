import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { Slot } from "radix-ui";
import type { ButtonHTMLAttributes, Ref } from "react";
import { cn } from "./cn";
import { useUiT } from "./ui.strings";

export const buttonVariants = cva(
  "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-[background,transform,border-color,box-shadow,filter,opacity] duration-200 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.97] disabled:pointer-events-none disabled:opacity-50 aria-busy:cursor-progress [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        gradient: "bg-[image:var(--grad)] font-semibold text-[color:var(--grad-ink)] shadow-[0_8px_28px_-10px_var(--accent-a)] hover:brightness-110",
        secondary: "border border-line bg-surface-2 text-fg hover:border-accent/60",
        outline: "border border-line bg-transparent text-fg hover:border-accent/60 hover:bg-surface-2",
        ghost: "text-muted hover:bg-surface-2 hover:text-fg",
        destructive:
          "border border-[color:var(--danger-edge)] bg-[color:var(--danger-soft)] font-semibold text-danger hover:bg-[color:var(--danger-soft-hover)]",
        link: "rounded-md text-accent-text underline-offset-4 hover:underline",
      },
      size: {
        sm: "h-8 px-3 text-xs",
        md: "h-10 px-4",
        lg: "h-12 px-6 text-base",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "secondary", size: "md" },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  /** Shows a spinner and blocks clicks, so a slow submit cannot fire twice. */
  loading?: boolean;
  /** Render the child element (e.g. a router link) with the button styles. */
  asChild?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

/** The kit's button; `loading` disables it and sets aria-busy. */
export function Button({ className, variant, size, loading = false, asChild = false, disabled, children, type = "button", ref, ...props }: ButtonProps) {
  const tr = useUiT();
  const classes = cn(buttonVariants({ variant, size }), className);
  if (asChild) {
    return (
      <Slot.Root className={classes} {...props}>
        {children}
      </Slot.Root>
    );
  }
  return (
    <button ref={ref} type={type} className={classes} disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
      {loading && <span className="sr-only">{tr("loading")}</span>}
      {children}
    </button>
  );
}
