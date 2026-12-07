import { cva, type VariantProps } from "class-variance-authority";
import { Avatar as AvatarPrimitive, Separator as SeparatorPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "./cn";
import "./ui.css";

const badgeVariants = cva("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", {
  variants: {
    variant: {
      neutral: "border-border bg-secondary text-muted-foreground",
      accent: "border-primary/40 bg-primary/10 text-primary",
      success: "border-chart-2/40 bg-chart-2/10 text-chart-2",
      danger: "border-destructive/50 bg-destructive/10 text-destructive",
      warning: "border-warning/50 bg-warning/15 text-foreground",
    },
  },
  defaultVariants: { variant: "neutral" },
});

export function Badge({ className, variant, ...props }: ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-border bg-card/80 backdrop-blur-sm", className)} {...props} />;
}
export const CardHeader = ({ className, ...p }: ComponentProps<"div">) => <div className={cn("grid gap-1 p-5 pb-0", className)} {...p} />;
export const CardTitle = ({ className, ...p }: ComponentProps<"h3">) => <h3 className={cn("font-display text-base font-semibold", className)} {...p} />;
export const CardDescription = ({ className, ...p }: ComponentProps<"p">) => <p className={cn("text-sm text-muted-foreground", className)} {...p} />;
export const CardContent = ({ className, ...p }: ComponentProps<"div">) => <div className={cn("p-5", className)} {...p} />;
export const CardFooter = ({ className, ...p }: ComponentProps<"div">) => <div className={cn("flex items-center gap-2 p-5 pt-0", className)} {...p} />;

export function Avatar({ className, ...props }: ComponentProps<typeof AvatarPrimitive.Root>) {
  return <AvatarPrimitive.Root className={cn("relative inline-flex size-9 shrink-0 overflow-hidden rounded-full border border-border", className)} {...props} />;
}
export const AvatarImage = ({ className, ...p }: ComponentProps<typeof AvatarPrimitive.Image>) => (
  <AvatarPrimitive.Image className={cn("size-full object-cover", className)} {...p} />
);
export const AvatarFallback = ({ className, ...p }: ComponentProps<typeof AvatarPrimitive.Fallback>) => (
  <AvatarPrimitive.Fallback
    className={cn("grid size-full place-items-center bg-primary text-xs font-semibold text-primary-foreground uppercase", className)}
    {...p}
  />
);

/** Placeholder block; hidden from assistive tech (pair with a labelled busy region). */
export function Skeleton({ className, ...props }: ComponentProps<"div">) {
  return <div aria-hidden="true" className={cn("ui-skeleton h-4 rounded-lg", className)} {...props} />;
}

export function Separator({ className, orientation = "horizontal", decorative = true, ...props }: ComponentProps<typeof SeparatorPrimitive.Root>) {
  return (
    <SeparatorPrimitive.Root
      orientation={orientation}
      decorative={decorative}
      className={cn("shrink-0 bg-border", orientation === "horizontal" ? "h-px w-full" : "h-full w-px", className)}
      {...props}
    />
  );
}
