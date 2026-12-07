import { CheckCircle, Info, WarningCircle, Warning } from "@phosphor-icons/react";
import type { ButtonHTMLAttributes, ComponentType, ReactNode } from "react";

type IconType = ComponentType<{ size?: number; weight?: "regular" | "bold" | "fill"; className?: string }>;

export function Button({
  variant = "primary",
  icon: Icon,
  iconRight: IconRight,
  className = "",
  children,
  ...p
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; icon?: IconType; iconRight?: IconType }) {
  const styles = {
    primary: "bg-brand text-white hover:bg-brand-deep disabled:bg-line disabled:text-ink-faint",
    secondary: "border border-line bg-paper text-ink hover:bg-mist disabled:text-ink-faint disabled:hover:bg-paper",
    danger: "border border-line bg-paper text-bad hover:bg-bad-soft",
  }[variant];
  return (
    <button
      type="button"
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors disabled:cursor-not-allowed ${styles} ${className}`}
      {...p}
    >
      {Icon && <Icon size={16} weight="bold" />}
      {children}
      {IconRight && <IconRight size={16} weight="bold" />}
    </button>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {hint && <span className="ml-2 text-ink-faint">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

export const inputClass =
  "w-full rounded-[10px] border border-line bg-paper px-3 py-2 text-sm placeholder:text-ink-faint focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand-soft";

export function Section({ title, icon: Icon, description, children }: { title: string; icon?: IconType; description?: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-paper p-5">
      <header className="flex items-start gap-3">
        {Icon && (
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand">
            <Icon size={18} weight="bold" />
          </span>
        )}
        <div>
          <h2 className="text-[15px] font-semibold tracking-[-0.02em]">{title}</h2>
          {description && <p className="mt-0.5 text-sm text-ink-soft">{description}</p>}
        </div>
      </header>
      {children}
    </section>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "warn" | "ok"; children: ReactNode }) {
  const c = {
    info: ["bg-brand-soft text-brand-deep", Info],
    ok: ["bg-brand-soft text-brand-deep", CheckCircle],
    warn: ["bg-warn-soft text-warn", Warning],
    error: ["bg-bad-soft text-bad", WarningCircle],
  }[tone] as [string, IconType];
  const Icon = c[1];
  return (
    <p className={`flex items-start gap-2 rounded-xl px-3.5 py-2.5 text-sm ${c[0]}`}>
      <Icon size={18} weight="bold" className="mt-px shrink-0" />
      <span>{children}</span>
    </p>
  );
}

export function Bar({ value, max }: { value: number; max: number }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-mist" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${pct}%` }} />
    </div>
  );
}
