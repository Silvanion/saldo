import { describe, it, expect } from "vitest";
import { prepareStateForRemoteSave, deriveKeyFromPin, activeKeys, clearActiveKeys } from "./services/crypto";
import { AppState, Profile } from "./types";

describe("Ochrona danych — szyfrowanie profili z PIN-em przed zapisem", () => {
  it("prepareStateForRemoteSave encrypts profiles with PIN and leaves open profiles unchanged", async () => {
    clearActiveKeys();

    const pinProfileId = "prof-pin";
    const openProfileId = "prof-open";

    const key = await deriveKeyFromPin("1234", "salt123");
    activeKeys[pinProfileId] = key;

    const pinProfile: Profile = {
      id: pinProfileId,
      name: "Profil PIN",
      kind: "personal",
      pinHash: "hash123",
      salt: "salt123",
      transactions: [{ id: "t1", name: "Tajny Zakup", type: "expense", amount: 50, isoDate: "2026-01-01", category: "Jedzenie", account: "Główne",
          currency: "PLN"
    }],
      payments: [],
      goals: [],
      investments: [],
      currency: "PLN", budgets: {}
    };

    const openProfile: Profile = {
      id: openProfileId,
      name: "Profil Jawny",
      kind: "shared",
      transactions: [{ id: "t2", name: "Faktura Jawna", type: "income", amount: 2000, isoDate: "2026-01-02", category: "Usługi", account: "Firmowe",
          currency: "PLN"
    }],
      payments: [],
      goals: [],
      investments: [],
      currency: "PLN", budgets: {}
    };

    const state: AppState = {
      profiles: [pinProfile, openProfile],
      activeProfileId: pinProfileId,
      schemaVersion: 1,
      updatedAt: "2026-01-01T00:00:00Z",
      lastModifiedBy: "test@example.com",
      driveFileId: "file-999",
      recurringRules: [],
      transactionRules: []
    };

    const prepared = await prepareStateForRemoteSave(state);

    const savedPinProfile = prepared.profiles.find((p) => p.id === pinProfileId)!;
    const savedOpenProfile = prepared.profiles.find((p) => p.id === openProfileId)!;

    // PIN profile must be encrypted
    expect(savedPinProfile.encryptedPayload).toBeDefined();
    expect(savedPinProfile.transactions).toHaveLength(0);

    // Open profile must remain plaintext
    expect(savedOpenProfile.encryptedPayload).toBeUndefined();
    expect(savedOpenProfile.transactions).toHaveLength(1);
    expect(savedOpenProfile.transactions[0].name).toBe("Faktura Jawna");
  });
});
