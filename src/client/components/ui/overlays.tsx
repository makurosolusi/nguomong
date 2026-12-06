import { cva, type VariantProps } from "class-variance-authority";
import { X } from "lucide-react";
import { AlertDialog as AlertPrimitive, Dialog as DialogPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { buttonVariants } from "./button";
import { cn } from "./cn";
import "./ui.css";
import { useUiT } from "./ui.strings";

const overlayClasses = "ui-overlay fixed inset-0 z-50 bg-black/60 backdrop-blur-sm";
const panelClasses = "border border-border bg-card text-foreground shadow-2xl";

function CloseButton() {
  const tr = useUiT();
  return (
    <DialogPrimitive.Close
      aria-label={tr("close")}
      className="absolute top-3 right-3 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring"
    >
      <X className="size-4" aria-hidden="true" />
    </DialogPrimitive.Close>
  );
}

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;
export const DialogTitle = ({ className, ...p }: ComponentProps<typeof DialogPrimitive.Title>) => (
  <DialogPrimitive.Title className={cn("font-display text-lg font-semibold", className)} {...p} />
);
export const DialogDescription = ({ className, ...p }: ComponentProps<typeof DialogPrimitive.Description>) => (
  <DialogPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...p} />
);

/** Centered modal; title and description must be rendered inside for screen readers. */
export function DialogContent({ className, children, ...props }: ComponentProps<typeof DialogPrimitive.Content>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlayClasses} />
      <DialogPrimitive.Content
        className={cn("ui-pop fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl p-6", panelClasses, className)}
        {...props}
      >
        {children}
        <CloseButton />
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}

export const AlertDialog = AlertPrimitive.Root;
export const AlertDialogTrigger = AlertPrimitive.Trigger;
export const AlertDialogTitle = ({ className, ...p }: ComponentProps<typeof AlertPrimitive.Title>) => (
  <AlertPrimitive.Title className={cn("font-display text-lg font-semibold", className)} {...p} />
);
export const AlertDialogDescription = ({ className, ...p }: ComponentProps<typeof AlertPrimitive.Description>) => (
  <AlertPrimitive.Description className={cn("text-sm text-muted-foreground", className)} {...p} />
);
export const AlertDialogAction = ({ className, variant, ...p }: ComponentProps<typeof AlertPrimitive.Action> & VariantProps<typeof buttonVariants>) => (
  <AlertPrimitive.Action className={cn(buttonVariants({ variant: variant ?? "gradient" }), className)} {...p} />
);
export const AlertDialogCancel = ({ className, ...p }: ComponentProps<typeof AlertPrimitive.Cancel>) => (
  <AlertPrimitive.Cancel className={cn(buttonVariants({ variant: "outline" }), className)} {...p} />
);

/** Modal that needs an explicit answer: no outside-click dismiss, focus starts on Cancel. */
export function AlertDialogContent({ className, children, ...props }: ComponentProps<typeof AlertPrimitive.Content>) {
  return (
    <AlertPrimitive.Portal>
      <AlertPrimitive.Overlay className={overlayClasses} />
      <AlertPrimitive.Content
        className={cn("ui-pop fixed top-1/2 left-1/2 z-50 grid w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl p-6", panelClasses, className)}
        {...props}
      >
        {children}
      </AlertPrimitive.Content>
    </AlertPrimitive.Portal>
  );
}

const sheetVariants = cva("ui-sheet fixed z-50 flex flex-col gap-4 p-6", {
  variants: {
    side: {
      right: "inset-y-0 right-0 w-[min(22rem,90vw)] border-l",
      left: "inset-y-0 left-0 w-[min(22rem,90vw)] border-r",
      bottom: "inset-x-0 bottom-0 max-h-[85dvh] rounded-t-card border-t pb-[max(1.5rem,env(safe-area-inset-bottom))]",
    },
  },
  defaultVariants: { side: "right" },
});

export const Sheet = DialogPrimitive.Root;
export const SheetTrigger = DialogPrimitive.Trigger;
export const SheetTitle = DialogTitle;
export const SheetDescription = DialogDescription;

/** Edge-anchored drawer (mobile navigation, filters); `side="bottom"` makes a bottom sheet. */
export function SheetContent({ className, children, side = "right", ...props }: ComponentProps<typeof DialogPrimitive.Content> & VariantProps<typeof sheetVariants>) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className={overlayClasses} />
      <DialogPrimitive.Content data-side={side} className={cn(sheetVariants({ side }), panelClasses, className)} {...props}>
        {children}
        <CloseButton />
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
