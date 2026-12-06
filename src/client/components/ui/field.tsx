import { Label as LabelPrimitive } from "radix-ui";
import { useId, type ComponentProps, type ReactNode } from "react";
import { Controller, type Control, type ControllerRenderProps, type FieldPath, type FieldValues } from "react-hook-form";
import { cn } from "./cn";
import { useUiT } from "./ui.strings";

export const controlClasses =
  "w-full rounded-xl border border-border bg-secondary/70 px-3 text-sm text-foreground transition-[border-color,box-shadow] duration-150 placeholder:text-muted-foreground/80 hover:border-primary/50 focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:outline-destructive";

export function Input({ className, type = "text", ...props }: ComponentProps<"input">) {
  return <input type={type} className={cn(controlClasses, "h-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(controlClasses, "min-h-24 resize-y py-2", className)} {...props} />;
}

export function Label({ className, ...props }: ComponentProps<typeof LabelPrimitive.Root>) {
  return <LabelPrimitive.Root className={cn("text-sm font-medium text-foreground select-none peer-disabled:opacity-50", className)} {...props} />;
}

/** Props a control must spread to be wired to its FormField label, hint and error. */
export interface FieldControlProps {
  id: string;
  "aria-describedby"?: string;
  "aria-invalid"?: true;
  "aria-required"?: true;
}

interface FormFieldProps {
  label: ReactNode;
  description?: ReactNode;
  /** Already-translated error message; shown with role="alert" semantics via aria-live. */
  error?: string;
  required?: boolean;
  className?: string;
  /** Render the control with the wiring props (`id`, `aria-describedby`, `aria-invalid`). */
  children: (control: FieldControlProps) => ReactNode;
}

/** Label + control + hint + error, with ids and aria-describedby wired for you. */
export function FormField({ label, description, error, required, className, children }: FormFieldProps) {
  const tr = useUiT();
  const id = useId();
  const descId = `${id}-desc`;
  const errId = `${id}-err`;
  const describedBy = [description ? descId : null, error ? errId : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className={cn("grid gap-1.5", className)}>
      <Label htmlFor={id}>
        {label}
        {required && (
          <span className="ml-1 text-destructive" aria-hidden="true">
            *
          </span>
        )}
        {required && <span className="sr-only"> ({tr("required")})</span>}
      </Label>
      {children({ id, "aria-describedby": describedBy, "aria-invalid": error ? true : undefined, "aria-required": required ? true : undefined })}
      {description && (
        <p id={descId} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
      <p id={errId} aria-live="polite" className={cn("text-xs font-medium text-destructive", !error && "hidden")}>
        {error}
      </p>
    </div>
  );
}

interface RhfFieldProps<T extends FieldValues, N extends FieldPath<T>> extends Omit<FormFieldProps, "error" | "children"> {
  control: Control<T>;
  name: N;
  children: (control: FieldControlProps, field: ControllerRenderProps<T, N>) => ReactNode;
}

/** FormField bound to react-hook-form: the zod resolver's message becomes the field error. */
export function RhfField<T extends FieldValues, N extends FieldPath<T>>({ control, name, children, ...rest }: RhfFieldProps<T, N>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => (
        <FormField {...rest} error={fieldState.error?.message}>
          {(wiring) => children(wiring, field)}
        </FormField>
      )}
    />
  );
}
