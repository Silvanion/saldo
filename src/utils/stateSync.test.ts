import { describe, it, expect } from "vitest";
import { createEmptyState, validateAndMigrateState } from "./stateMigration";
import { AppState } from "../types";

describe("ustawienia AppState przezywaja migracje", () => {
  it("autoLockMinutes nie znika przy przeladowaniu", () => {
    const migrated = validateAndMigrateState({ profiles: [], autoLockMinutes: 15 });
    expect(migrated.autoLockMinutes).toBe(15);
  });

  it("blokada „od razu” po zminimalizowaniu przezywa przeladowanie", () => {
    expect(validateAndMigrateState({ profiles: [], lockAfterLeaveMinutes: 0 }).lockAfterLeaveMinutes).toBe(0);
    expect(validateAndMigrateState({ profiles: [] }).lockAfterLeaveMinutes).toBeUndefined();
  });

  it("aiMode / localAiEndpoint / localAiModel sa zachowane", () => {
    const migrated = validateAndMigrateState({
      profiles: [],
      aiMode: "local",
      localAiEndpoint: "http://localhost:11434/api/generate",
      localAiModel: "llama3"
    });
    expect(migrated.aiMode).toBe("local");
    expect(migrated.localAiEndpoint).toBe("http://localhost:11434/api/generate");
    expect(migrated.localAiModel).toBe("llama3");
  });

  it("odrzuca smieciowe wartosci ustawien", () => {
    const migrated = validateAndMigrateState({
      profiles: [],
      aiMode: "cokolwiek",
      autoLockMinutes: "duzo"
    });
    expect(migrated.aiMode).toBeUndefined();
    expect(migrated.autoLockMinutes).toBeUndefined();
  });

  it("odrzuca autoLockMinutes o wartosci nieskonczonej", () => {
    const migrated = validateAndMigrateState({ profiles: [], autoLockMinutes: Infinity });
    expect(migrated.autoLockMinutes).toBeUndefined();
  });
});

describe("createEmptyState", () => {
  it("tworzy jeden pusty profil ustawiony jako aktywny", () => {
    const state = createEmptyState("kto@example.com");
    expect(state.profiles).toHaveLength(1);
    expect(state.activeProfileId).toBe(state.profiles[0].id);
    expect(state.profiles[0].transactions).toEqual([]);
    expect(state.profiles[0].payments).toEqual([]);
    expect(state.profiles[0].goals).toEqual([]);
    expect(state.profiles[0].investments).toEqual([]);
    expect(state.profiles[0].budgets).toEqual({});
    expect(state.lastModifiedBy).toBe("kto@example.com");
  });

  it("kolejne wywolania daja rozne identyfikatory profilu", () => {
    expect(createEmptyState().profiles[0].id).not.toBe(createEmptyState().profiles[0].id);
  });
});
