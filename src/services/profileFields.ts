import type { Profile } from "../types";

/**
 * Podział pól profilu na szyfrowane i jawne, wspólny dla formatu v1 (crypto.ts) i v2 (vaultV2.ts).
 * Pole spoza tych list zostałoby na dysku jawnym tekstem, dlatego brak decyzji zatrzymuje kompilację.
 */

/** Dane finansowe: szyfrowane w obu formatach. */
export const PROFILE_DATA_FIELDS = [
  "transactions", "payments", "goals", "investments", "budgets", "recurringRules", "transactionRules",
  "settlements", "accounts", "smartRules", "debts", "debtPayoffScenarios", "financialPlans",
  "ownedAssets", "netWorthHistory", "removedAccounts", "customCategories", "exchangeJournal"
] as const;

/** Dane osobowe: szyfrowane w v2, jawne w v1, bo ekran wyboru profilu pokazuje je przed podaniem PIN-u. */
export const PROFILE_META_FIELDS = ["name", "partnerName", "avatar"] as const;

/** Pola, które celowo zostają jawne: potrzebne przed odszyfrowaniem albo nic nie mówią o finansach. */
type PublicField =
  | "id" | "kind" | "color" | "is_demo" | "currency"
  | "pinHash" | "salt" | "hasBiometrics" | "passkeyCredentialId" | "failedAttempts" | "lockedUntil"
  | "encryptedPayload" | "cryptoVersion";

type DataField = (typeof PROFILE_DATA_FIELDS)[number];
type UnclassifiedField = Exclude<keyof Profile, DataField | (typeof PROFILE_META_FIELDS)[number] | PublicField>;
// Błąd typu w tej linii wymienia pole Profile bez decyzji: dopisz je do jednej z list powyżej.
const allFieldsClassified: [UnclassifiedField] extends [never] ? true : UnclassifiedField = true;
void allFieldsClassified;

export type ProfileData = Required<Pick<Profile, DataField>>;

/** Puste dane profilu. Za każdym razem nowe tablice, żeby profile ich nie współdzieliły. */
export const emptyProfileData = (): ProfileData => ({
  transactions: [], payments: [], goals: [], investments: [], budgets: {}, recurringRules: [], transactionRules: [],
  settlements: [], accounts: [], smartRules: [], debts: [], debtPayoffScenarios: [], financialPlans: [],
  ownedAssets: [], netWorthHistory: [], removedAccounts: [], customCategories: [], exchangeJournal: []
});

/** Dane z pierwszego źródła, które ma dane pole; bez żadnego: wartość pusta. */
export function pickProfileData(...sources: Array<Partial<Profile>>): ProfileData {
  const data = emptyProfileData() as Record<DataField, unknown>;
  for (const field of PROFILE_DATA_FIELDS) {
    data[field] = sources.map((source) => source[field]).find((value) => value !== undefined && value !== null) ?? data[field];
  }
  return data as ProfileData;
}

export function hasProfileData(profile: Profile): boolean {
  return PROFILE_DATA_FIELDS.some((field) => Object.keys(profile[field] ?? {}).length > 0);
}
