import { useState } from "react";
import { getBrowserBackupReminder, snoozeBrowserBackup } from "../../services/browserStorage";
import { primaryButtonClass, textButtonClass } from "../settings/settingsUi";

/** W przeglądarce nie ma automatycznych kopii, a wyczyszczenie danych strony kasuje wszystko. */
export function BrowserBackupReminder({ onOpenBackup }: { onOpenBackup: () => void }) {
  const [reminder, setReminder] = useState(() => getBrowserBackupReminder());
  if (!reminder) return null;

  return (
    <section id="browser-backup-reminder" className="rounded-2xl border border-warning/30 bg-surface p-4 shadow-xs">
      <h2 className="text-base font-semibold text-text-main">
        {reminder === "never" ? "Twoje dane są tylko w tej przeglądarce" : "Ostatnia kopia ma ponad 30 dni"}
      </h2>
      <p className="mt-0.5 text-sm text-text-muted">
        Wyczyszczenie danych przeglądarki kasuje wszystko, a Saldo nie zapisuje tu kopii samo. Zapisz zaszyfrowany plik i trzymaj go poza tym urządzeniem.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onOpenBackup} className={primaryButtonClass}>Zapisz kopię</button>
        <button type="button" onClick={() => { snoozeBrowserBackup(); setReminder(null); }} className={textButtonClass}>Przypomnij za tydzień</button>
      </div>
    </section>
  );
}
