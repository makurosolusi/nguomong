import { Check, Minus } from "lucide-react";
import { Checkbox as CheckboxPrimitive, RadioGroup as RadioPrimitive, Switch as SwitchPrimitive } from "radix-ui";
import type { ComponentProps } from "react";
import { cn } from "./cn";

const ring = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50";

export function Checkbox({ className, ...props }: ComponentProps<typeof CheckboxPrimitive.Root>) {
  return (
    <CheckboxPrimitive.Root
      className={cn(
        "peer grid size-5 shrink-0 place-items-center rounded-md border border-line bg-surface-2/70 text-[color:var(--grad-ink)] transition-colors duration-150 hover:border-accent/60 aria-invalid:border-danger data-[state=checked]:border-transparent data-[state=checked]:bg-[image:var(--grad)] data-[state=indeterminate]:border-transparent data-[state=indeterminate]:bg-[image:var(--grad)]",
        ring,
        className,
      )}
      {...props}
    >
      <CheckboxPrimitive.Indicator>
        {props.checked === "indeterminate" ? <Minus className="size-3.5" strokeWidth={3} aria-hidden="true" /> : <Check className="size-3.5" strokeWidth={3} aria-hidden="true" />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export function Switch({ className, ...props }: ComponentProps<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-line bg-surface-2 p-0.5 transition-colors duration-200 data-[state=checked]:border-transparent data-[state=checked]:bg-[image:var(--grad)]",
        ring,
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="block size-[1.1rem] rounded-full bg-fg shadow transition-transform duration-200 ease-out data-[state=checked]:translate-x-5 data-[state=checked]:bg-[color:var(--grad-ink)]" />
    </SwitchPrimitive.Root>
  );
}

export function RadioGroup({ className, ...props }: ComponentProps<typeof RadioPrimitive.Root>) {
  return <RadioPrimitive.Root className={cn("grid gap-2", className)} {...props} />;
}

export function RadioItem({ className, ...props }: ComponentProps<typeof RadioPrimitive.Item>) {
  return (
    <RadioPrimitive.Item
      className={cn(
        "grid size-5 shrink-0 place-items-center rounded-full border border-line bg-surface-2/70 transition-colors duration-150 hover:border-accent/60 data-[state=checked]:border-accent",
        ring,
        className,
      )}
      {...props}
    >
      <RadioPrimitive.Indicator className="size-2.5 rounded-full bg-[image:var(--grad)]" />
    </RadioPrimitive.Item>
  );
}
