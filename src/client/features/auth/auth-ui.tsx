import { Eye, EyeOff, TriangleAlert } from "lucide-react";
import { useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Toaster } from "../../components/toaster";
import { Input } from "../../components/ui";
import "./auth.css";
import "./auth.strings";

/** Bar heights (percent) of the waveform: a soft speech-like envelope. */
const WAVE_HEIGHTS = [28, 46, 70, 52, 88, 64, 100, 76, 54, 82, 60, 38, 66, 90, 58, 34, 50, 72, 44, 26] as const;

/** Decorative waveform: bars breathe out of phase (static under reduced motion). */
export function VoiceWave({ className = "" }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`auth-wave flex h-8 items-center gap-[3px] ${className}`}>
      {WAVE_HEIGHTS.map((h, i) => (
        <span key={i} className="w-[3px] rounded-full" style={{ "--h": h, "--i": i } as CSSProperties} />
      ))}
    </div>
  );
}

/** Heading block of every signed-out page: waveform, title, subtitle, then the form; mounts the toaster. */
export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  return (
    <div className="grid gap-5">
      <header className="grid gap-2">
        <VoiceWave />
        <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted">{subtitle}</p>}
      </header>
      {children}
      <Toaster />
    </div>
  );
}

/** Password input with a show/hide toggle (the toggle stays out of the tab order flow of the form submit). */
export function PasswordInput(props: Omit<ComponentProps<typeof Input>, "type">) {
  const { t } = useTranslation("auth");
  const [shown, setShown] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={shown ? "text" : "password"} className="pr-11" />
      <button
        type="button"
        onClick={() => setShown((s) => !s)}
        aria-label={shown ? t("hidePassword") : t("showPassword")}
        aria-pressed={shown}
        className="absolute inset-y-0 right-0 grid w-10 place-items-center rounded-r-xl text-muted transition-colors hover:text-fg focus-visible:outline-2 focus-visible:outline-accent"
      >
        {shown ? <EyeOff className="size-4" aria-hidden="true" /> : <Eye className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}

/** Inline form-level error (credentials, banned, rate limit) announced to screen readers. */
export function FormAlert({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-[color:var(--danger-edge)] bg-[color:var(--danger-soft)] px-3 py-2.5 text-sm text-danger">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="grid gap-1.5">{children}</div>
    </div>
  );
}

/** Google "G" mark (the lucide set has no brand icons). */
export function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true">
      <path fill="#4285F4" d="M22.5 12.27c0-.8-.07-1.56-.2-2.27H12v4.3h5.9a5.04 5.04 0 0 1-2.19 3.31v2.75h3.54c2.07-1.9 3.25-4.72 3.25-8.09Z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.54-2.75c-.98.66-2.24 1.05-3.74 1.05-2.87 0-5.3-1.94-6.17-4.55H2.17v2.84A11 11 0 0 0 12 23Z" />
      <path fill="#FBBC05" d="M5.83 14.09a6.6 6.6 0 0 1 0-4.18V7.07H2.17a11 11 0 0 0 0 9.86l3.66-2.84Z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.07.56 4.21 1.65l3.15-3.15C17.45 2.09 14.97 1 12 1A11 11 0 0 0 2.17 7.07l3.66 2.84C6.7 7.32 9.13 5.38 12 5.38Z" />
    </svg>
  );
}
