import clsx from "clsx";
import { Info } from "lucide-react";
import { useId, type ReactNode } from "react";

/** Label with a one-line tooltip that opens on hover and keyboard focus. */
export function FieldLabel({ htmlFor, label, tip }: { htmlFor?: string; label: string; tip: string }) {
  const tipId = useId();
  return (
    <span className="field-label">
      <label htmlFor={htmlFor}>{label}</label>
      <span className="group/tip relative inline-flex">
        <button
          type="button"
          aria-describedby={tipId}
          aria-label={`${label}: ${tip}`}
          className="inline-flex size-5 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
        >
          <Info className="size-3.5" aria-hidden="true" />
        </button>
        <span
          id={tipId}
          role="tooltip"
          className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 w-52 max-w-[min(13rem,calc(100vw-2rem))] -translate-x-1/2 translate-y-1 rounded-lg border border-border bg-secondary px-3 py-2 text-xs font-normal tracking-normal text-foreground normal-case opacity-0 shadow-xl transition duration-150 ease-out delay-100 group-focus-within/tip:translate-y-0 group-focus-within/tip:opacity-100 group-hover/tip:translate-y-0 group-hover/tip:opacity-100"
        >
          {tip}
        </span>
      </span>
    </span>
  );
}

interface SegmentedProps<T extends string> {
  name: string;
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}

/** Radio-group segmented control; native radios give arrow-key navigation for free. */
export function Segmented<T extends string>({ name, label, value, options, onChange }: SegmentedProps<T>) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col rounded-xl border border-border bg-secondary/70 p-0.5">
      {options.map((o) => (
        <label
          key={o.value}
          className={clsx(
            "cursor-pointer rounded-[0.65rem] px-3 py-1.5 text-center text-sm transition-colors duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-ring",
            value === o.value ? "bg-card font-semibold text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          <input type="radio" className="sr-only" name={name} value={o.value} checked={value === o.value} onChange={() => onChange(o.value)} />
          {o.label}
        </label>
      ))}
    </div>
  );
}

export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx("relative h-6 w-11 shrink-0 rounded-full border border-border transition-colors duration-200", !checked && "bg-secondary")}
      style={checked ? { background: "var(--primary)" } : undefined}
    >
      <span
        className={clsx(
          "absolute top-0.5 left-0.5 size-5 rounded-full bg-foreground shadow transition-transform duration-200 ease-out",
          checked && "translate-x-5",
        )}
      />
    </button>
  );
}

export function Panel({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={clsx("card p-4 sm:p-5", className)}>{children}</section>;
}
