import { useApp } from "../../app/providers/AppContext";
import { readExchangeFile, writeExchangeFile, type PairKey } from "../../services/exchange/file";
import { buildChangesPackage, loadComputerState } from "../../services/exchange/phone";
import { exchangeFileName, formatExchangeTime, sendExchangeFile } from "../../services/exchange/transfer";
import { getLocalDateIso } from "../../utils";
import { countEntries } from "../../utils/format";

/** Wysłanie zmian i wczytanie stanu, wspólne dla Startu i ustawień telefonu. */
export function usePhoneExchange(pair: PairKey | null | undefined) {
  const { saveState, getLatestState, clearUndo, showToast, openModal } = useApp();

  const sendChanges = async () => {
    if (!pair) return;
    const file = await writeExchangeFile("changes", buildChangesPackage(getLatestState(), new Date().toISOString()), pair);
    if (await sendExchangeFile(exchangeFileName("zmiany", new Date()), file)) {
      showToast("Plik przekazany. Wczytaj go na komputerze.", "success");
    }
  };

  const loadState = async (text: string) => {
    if (!pair) return;
    const content = await readExchangeFile("state", text, pair);
    const result = loadComputerState(getLatestState(), content, getLocalDateIso());
    if (result.status === "otherPhone") throw new Error("Ten plik jest dla innego telefonu.");
    if (result.status === "older") throw new Error(`Telefon ma już ten sam albo nowszy stan, z ${formatExchangeTime(result.currentCreatedAt)}. Wybierz najnowszy plik.`);
    const save = async () => {
      await saveState(result.state);
      clearUndo();
      showToast(`Wczytano stan z ${formatExchangeTime(content.createdAt)}.`, "success");
    };
    if (result.droppedChanges === 0) return save();
    openModal("confirm", {
      title: "Usunięto profil na komputerze",
      message: `Razem z profilem przepadną niewysłane zmiany z telefonu (${countEntries(result.droppedChanges)}).`,
      confirmLabel: "Wczytaj mimo to",
      tone: "danger",
      onConfirm: save
    });
  };

  return { sendChanges, loadState };
}
