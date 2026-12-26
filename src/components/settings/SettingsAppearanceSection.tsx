import React, { useState, useEffect } from "react";
import { Moon, Monitor, Sun } from "lucide-react";
import { SettingRow, SettingsCard, ToggleRow } from "./settingsUi";

const THEMES = [
  { value: "light", label: "Jasny", icon: Sun },
  { value: "dark", label: "Ciemny", icon: Moon },
  { value: "auto", label: "Jak system", icon: Monitor }
] as const;

interface SettingsAppearanceSectionProps {
  theme: "light" | "dark" | "auto";
  onThemeChange: (newTheme: "light" | "dark" | "auto") => void;
}

export function SettingsAppearanceSection({
  theme,
  onThemeChange
}: SettingsAppearanceSectionProps) {
  const [isAutostartEnabled, setIsAutostartEnabled] = useState<boolean>(false);
  const [isAutoUpdateCheckEnabled, setIsAutoUpdateCheckEnabled] = useState<boolean>(true);
  const [isDesktopAvailable, setIsDesktopAvailable] = useState<boolean>(false);

  useEffect(() => {
    if (typeof window !== "undefined" && window.electronAPI?.getLoginItem) {
      setIsDesktopAvailable(true);
      window.electronAPI.getLoginItem().then((enabled) => {
        setIsAutostartEnabled(Boolean(enabled));
      }).catch(() => {});
      window.electronAPI.getAutoUpdateCheck?.().then(setIsAutoUpdateCheckEnabled).catch(() => {});
    }
  }, []);

  const handleToggleAutoUpdateCheck = async (checked: boolean) => {
    const saved = await window.electronAPI?.setAutoUpdateCheck?.(checked);
    if (saved !== undefined) setIsAutoUpdateCheckEnabled(saved);
  };

  const handleToggleAutostart = async (checked: boolean) => {
    setIsAutostartEnabled(checked);
    if (window.electronAPI?.setLoginItem) {
      try {
        const res = await window.electronAPI.setLoginItem(checked);
        setIsAutostartEnabled(Boolean(res));
      } catch {
        // zachowaj bieżący stan w przypadku błędu
      }
    }
  };

  return (
    <div className="space-y-5">
      <SettingsCard id="settings-theme-card" title="Motyw">
        <div className="grid grid-cols-3 gap-2 sm:gap-3" id="theme-selectors-grid">
          {THEMES.map(({ value, label, icon: Icon }) => (
            <button
              key={value}
              type="button"
              id={`btn-set-theme-${value}`}
              aria-pressed={theme === value}
              onClick={() => onThemeChange(value)}
              className={`flex min-h-20 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border px-2 text-base font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-focus-ring ${
                theme === value ? "border-brand bg-brand-subtle text-brand" : "border-border text-text-main hover:bg-surface-2"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden="true" />
              {label}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-text-muted">„Jak system” przełącza się razem z ustawieniem komputera lub telefonu.</p>
      </SettingsCard>

      {isDesktopAvailable && (
        <SettingsCard id="settings-desktop-card" title="Aplikacja na komputerze">
          <div className="divide-y divide-border/60">
            <ToggleRow
              id="toggle-autostart"
              title="Uruchamiaj Saldo przy starcie systemu"
              checked={isAutostartEnabled}
              onChange={(checked) => void handleToggleAutostart(checked)}
            />
            <ToggleRow
              id="toggle-auto-update-check"
              title="Sprawdzaj aktualizacje przy starcie"
              description="Pyta GitHuba o numer najnowszej wersji. GitHub widzi wtedy Twój adres IP, ale nie dane z aplikacji. Ręczne sprawdzanie z menu działa zawsze."
              checked={isAutoUpdateCheckEnabled}
              onChange={(checked) => void handleToggleAutoUpdateCheck(checked)}
            />
            <SettingRow
              title="Szybki wydatek z dowolnego miejsca"
              description="Skrót otwiera formularz wpisu także wtedy, gdy pracujesz w innym programie."
            >
              <kbd className="rounded-lg border border-border bg-surface-2 px-2 py-1 text-sm font-medium text-text-main">Cmd/Ctrl + Shift + E</kbd>
            </SettingRow>
          </div>
        </SettingsCard>
      )}
    </div>
  );
}
