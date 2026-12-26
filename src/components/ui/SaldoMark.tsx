/** Znak Saldo na ciemnozielonym tle. Ikony z tych samych ścieżek tworzy scripts/generate-icons.mjs. */
export function SaldoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="16 16 68 68" className={className} aria-hidden="true">
      <path className="fill-hero-accent" d="M16.84 57.5A34 34 0 0 1 80.75 35.5H60A13.5 13.5 0 0 0 46.5 49V51A6.5 6.5 0 0 1 40 57.5Z" />
      <path className="fill-white" d="M83.16 42.5A34 34 0 0 1 19.25 64.5H40A13.5 13.5 0 0 0 53.5 51V49A6.5 6.5 0 0 1 60 42.5Z" />
    </svg>
  );
}
