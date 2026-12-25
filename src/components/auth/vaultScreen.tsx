import React from "react";

export const primary = "w-full px-4 py-2.5 rounded-xl bg-brand text-text-inverse font-bold text-sm hover:bg-brand-hover active:scale-[0.98] transition-all disabled:opacity-50 cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring";
export const secondary = "w-full px-4 py-2.5 rounded-xl border border-border text-text-muted text-sm hover:text-text-main cursor-pointer focus-visible:ring-2 focus-visible:ring-focus-ring";
export const input = "w-full px-3 py-2 rounded-xl border border-border bg-bg-base text-text-main font-mono focus-visible:ring-2 focus-visible:ring-focus-ring";

/** Komunikat na czas usuwania jawnych plików (services/storageScrub.ts). */
export const SCRUB_LABEL = "Usuwanie starych, niezaszyfrowanych plików. Saldo uruchomi się ponownie…";

/** Ekran skarbca przed otwarciem aplikacji. Nagłówek w środku ma id `vault-title`. */
export function VaultScreen({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-bg-base text-text-main flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface border border-border rounded-2xl p-6 shadow-sm space-y-4" role="dialog" aria-labelledby="vault-title">{children}</div>
    </div>
  );
}
