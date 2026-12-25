import React from "react";

/** Wspólny wygląd ustawień: jedna karta na temat, wiersze z opisem po lewej i działaniem po prawej. */

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring";
const buttonBase = `inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${focusRing}`;

export const primaryButtonClass = `${buttonBase} bg-brand text-text-inverse hover:bg-brand-hover`;
export const secondaryButtonClass = `${buttonBase} border border-border bg-surface text-text-main hover:bg-surface-2`;
export const dangerButtonClass = `${buttonBase} border border-danger/30 bg-surface text-danger hover:bg-danger-subtle`;
export const textButtonClass = `inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-sm font-semibold text-brand hover:bg-brand-subtle disabled:opacity-50 ${focusRing}`;
export const iconButtonClass = `inline-flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-text-muted transition-colors hover:bg-surface-2 hover:text-text-main disabled:cursor-not-allowed disabled:opacity-30 ${focusRing}`;
export const fieldClass = `min-h-11 w-full min-w-0 rounded-xl border border-border bg-surface px-3 text-base text-text-main md:text-sm ${focusRing}`;
export const labelClass = "mb-1 block text-sm font-medium text-text-muted";

interface SettingsCardProps {
  title: string;
  description?: React.ReactNode;
  id?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}

export function SettingsCard({ title, description, id, action, children }: SettingsCardProps) {
  return (
    <section id={id} className="min-w-0 rounded-2xl border border-border/70 bg-surface p-4 shadow-xs sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 max-w-2xl flex-1 basis-64">
          <h3 className="text-lg font-semibold tracking-tight text-text-main">{title}</h3>
          {description && <p className="mt-1 text-sm leading-relaxed text-text-muted">{description}</p>}
        </div>
        {action}
      </div>
      {children && <div className="mt-4">{children}</div>}
    </section>
  );
}

interface SettingRowProps {
  title: React.ReactNode;
  description?: React.ReactNode;
  children?: React.ReactNode;
}

/** Wiersz ustawienia. Na wąskim ekranie działanie schodzi pod opis. */
export function SettingRow({ title, description, children }: SettingRowProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <p className="text-base font-medium text-text-main">{title}</p>
        {description && <p className="mt-0.5 text-sm leading-relaxed text-text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}

interface ToggleRowProps {
  id: string;
  title: string;
  description?: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export function ToggleRow({ id, title, description, checked, onChange }: ToggleRowProps) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center justify-between gap-6 py-3">
      <span className="min-w-0">
        <span className="block text-base font-medium text-text-main">{title}</span>
        {description && <span className="mt-0.5 block text-sm leading-relaxed text-text-muted">{description}</span>}
      </span>
      <span className="relative shrink-0">
        <input id={id} type="checkbox" className="peer sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span
          aria-hidden="true"
          className="block h-7 w-12 rounded-full bg-text-faint/50 transition-colors after:absolute after:left-1 after:top-1 after:h-5 after:w-5 after:rounded-full after:bg-white after:shadow-sm after:transition-transform after:content-[''] peer-checked:bg-brand peer-checked:after:translate-x-5 peer-focus-visible:ring-2 peer-focus-visible:ring-focus-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-surface"
        />
      </span>
    </label>
  );
}
