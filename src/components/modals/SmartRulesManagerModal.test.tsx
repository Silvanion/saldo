/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SmartRulesManagerModal } from "./SmartRulesManagerModal";
import type { SmartRule } from "../../types";

const rule = {
  id: "r1",
  name: "Piekarnia",
  enabled: true,
  priority: 1,
  createdAt: "2026-12-01T00:00:00.000Z",
  condition: { field: "name", operator: "contains", value: "piekarnia" },
  action: { categoryId: "Jedzenie" }
} as unknown as SmartRule;

afterEach(cleanup);

describe("SmartRulesManagerModal", () => {
  it("otwiera się i usuwa regułę po potwierdzeniu", () => {
    const onDeleteRule = vi.fn();
    render(
      <SmartRulesManagerModal isOpen onClose={vi.fn()} rules={[rule]} onToggleRule={vi.fn()} onDeleteRule={onDeleteRule} getCategoryName={(id) => id} />
    );
    expect(screen.getByRole("dialog", { name: "Zarządzaj inteligentnymi regułami" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Usuń regułę" }));
    const confirm = screen.getByRole("dialog", { name: "Usuń regułę" });
    fireEvent.click(confirm.querySelectorAll("button")[1]);
    expect(onDeleteRule).toHaveBeenCalledWith("r1");
  });
});
