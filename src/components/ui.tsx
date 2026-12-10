import { CircleAlert, LoaderCircle, X } from "lucide-react";
import type { ButtonHTMLAttributes, ReactNode } from "react";

export function Card({ title, subtitle, actions, children, className = "" }: { title?: string; subtitle?: string; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`rounded-lg border border-line bg-panel/70 ${className}`}>
      {(title || actions) && (
        <header className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
          <div className="min-w-0">
            {title && <h2 className="text-sm font-medium text-ink">{title}</h2>}
            {subtitle && <p className="mt-0.5 text-xs text-mute">{subtitle}</p>}
          </div>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-signal text-bg hover:bg-signal/90 disabled:bg-signal/30 disabled:text-bg/60",
  secondary: "border border-line bg-raised text-ink hover:border-mute/50 disabled:text-mute/50 disabled:hover:border-line",
  danger: "bg-danger/90 text-bg hover:bg-danger disabled:bg-danger/30",
  ghost: "text-mute hover:bg-raised hover:text-ink disabled:opacity-40",
};

export function Button({ variant = "secondary", busy, className = "", children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; busy?: boolean }) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || busy}
      className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 disabled:cursor-not-allowed ${VARIANTS[variant]} ${className}`}
    >
      {busy && <LoaderCircle className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function ErrorBanner({ message, onDismiss }: { message: string | null; onDismiss?: () => void }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
      <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} aria-label="Dismiss" className="text-danger/70 hover:text-danger">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}

export function PageHeader({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-mute">{subtitle}</p>
    </div>
  );
}

export function Readout({ label, value, unit, tone = "ink" }: { label: string; value: string; unit?: string; tone?: "ink" | "speech" | "signal" | "warn" }) {
  const color = { ink: "text-ink", speech: "text-speech", signal: "text-signal", warn: "text-warn" }[tone];
  return (
    <div className="rounded-md border border-line bg-bg/40 px-3 py-2.5">
      <div className="text-[11px] uppercase tracking-wider text-mute">{label}</div>
      <div className={`mt-1 font-mono text-lg tabular-nums ${color}`}>
        {value}
        {unit && <span className="ml-1 text-xs text-mute">{unit}</span>}
      </div>
    </div>
  );
}
