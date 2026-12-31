import { useApp } from "../../app/providers/AppContext";
import { readExchangeFile, writeExchangeFile, type PairKey } from "../../services/exchange/file";
import { buildChangesPackage, buildPhonePlan, isPlanWaiting, loadComputerState } from "../../services/exchange/phone";
import { exchangeFileName, formatExchangeTime, sendExchangeFile } from "../../services/exchange/transfer";
import { getLocalDateIso } from "../../utils";
import { countEntries } from "../../utils/format";

/** Wysłanie zmian i wczytanie stanu, wspólne dla Startu i ustawień telefonu. */
export function usePhoneExchange(pair: PairKey | null | undefined) {
  const { saveState, getLatestState, clearUndo, showToast, openModal } = useApp();

  const sendChanges = async () => {
    if (!pair) return;
    const state = getLatestState();
    const now = new Date();
    const isPlan = isPlanWaiting(state);
    const file = isPlan
      ? await writeExchangeFile("plan", buildPhonePlan(state, now.toISOString()), pair)
      : await writeExchangeFile("changes", buildChangesPackage(state, now.toISOString()), pair);
    if (await sendExchangeFile(exchangeFileName(isPlan ? "plan" : "zmiany", now), file)) {
      showToast("Plik przekazany. Wczytaj go na komputerze.", "success");
    }
  };

  const loadState = async (text: string) => {
    if (!pair) return;
    const content = await readExchangeFile("state", text, pair);
    const result = loadComputerState(getLatestState(), content, getLocalDateIso());
    if (result.status === "otherPhone") throw new Error("Ten plik jest dla innego telefonu.");
    if (result.status === "older") throw new Error(`Telefon ma już ten sam albo nowszy stan, z ${formatExchangeTime(result.currentCreatedAt)}. Wybierz najnowszy plik.`);
    if (result.status === "planMissing") {
      const current = getLatestState();
      if (current.exchange?.role === "phone") await saveState({ ...current, exchange: { ...current.exchange, ownPlan: "waiting" } });
      throw new Error("Komputer nie ma planu z tego telefonu, więc ten stan by go skasował. Wyślij plan, przyjmij go na komputerze i dopiero wtedy wczytaj nowy stan.");
    }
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
