// @vitest-environment node
import { describe, it, expect } from "vitest";
import { decryptProfile, deriveKeyFromPin, encryptProfile, generateRandomSalt } from "./crypto";
import { validateAndMigrateState } from "../utils/stateMigration";
import type { Profile } from "../types";

const plan = { id: "plan-1", title: "Zbuduj poduszkę", items: [] };
const profile = { id: "p1", name: "Dom", transactions: [], payments: [], goals: [], investments: [], budgets: {}, currency: "PLN", financialPlans: [plan] } as unknown as Profile;

describe("plany działań (financialPlans) w zapisie", () => {
  it("wczytanie stanu ich nie gubi", () => {
    expect(validateAndMigrateState({ profiles: [profile] }).profiles[0].financialPlans).toEqual([plan]);
  });

  it("profil z PIN-em: na dysku tylko w szyfrogramie, po odblokowaniu wracają", async () => {
    const key = await deriveKeyFromPin("482193", generateRandomSalt());
    const sealed = await encryptProfile(profile, key);
    expect(JSON.stringify(sealed)).not.toContain("Zbuduj");
    expect((await decryptProfile(sealed, key)).financialPlans).toEqual([plan]);
  });
});
