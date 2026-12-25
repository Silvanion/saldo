import type { Transaction } from "../types";
import type { ShowToast } from "../hooks/useToast";

/** Usuwa z profilu wpisy o podanych id i wstawia nowe; wpis o tym samym id jest podmieniany w miejscu. */
export type ReplaceTransactions = (profileId: string, removedIds: string[], added: Transaction[]) => void;

interface ReplaceWithUndoOptions {
  replace: ReplaceTransactions;
  showToast?: ShowToast;
  profileId: string;
  removed: Transaction[];
  added: Transaction[];
  message: string;
}

/** Zmienia wpisy i pokazuje komunikat z „Cofnij”, które przywraca ich poprzednią postać. */
export function replaceWithUndo({ replace, showToast, profileId, removed, added, message }: ReplaceWithUndoOptions) {
  const ids = (list: Transaction[]) => list.map((tx) => tx.id);
  replace(profileId, ids(removed), added);
  showToast?.(message, "success", {
    label: "Cofnij",
    onClick: () => replace(profileId, ids(added), removed)
  });
}
