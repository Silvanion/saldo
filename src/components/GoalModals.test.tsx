/**
 * @vitest-environment jsdom
 */
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { GoalModal, GoalDepositModal } from "./Modals";

describe("GoalModals — GoalModal & GoalDepositModal UI Unification", () => {
  afterEach(() => {
    cleanup();
  });

  describe("GoalModal", () => {
    it("renders modal header with eyebrow and title, and triggers close callback", () => {
      const onClose = vi.fn();
      render(<GoalModal isOpen={true} onClose={onClose} onSave={vi.fn()} />);

      expect(screen.getByText("Oszczędności")).toBeTruthy();
      expect(screen.getByText("Nowy cel oszczędnościowy")).toBeTruthy();

      const closeBtn = screen.getByRole("button", { name: "Zamknij" });
      expect(closeBtn).toBeTruthy();
      expect(closeBtn.className).toContain("min-h-[44px]");
      expect(closeBtn.className).toContain("min-w-[44px]");
      expect(closeBtn.className).toContain("focus-visible:ring-focus-ring");

      fireEvent.click(closeBtn);
      expect(onClose).toHaveBeenCalled();
    });

    it("renders form inputs with standard touch target and handles valid submission", () => {
      const onSave = vi.fn();
      const onClose = vi.fn();
      render(<GoalModal isOpen={true} onClose={onClose} onSave={onSave} />);

      const nameInput = screen.getByLabelText(/Nazwa celu/i);
      const targetInput = screen.getByLabelText(/Kwota docelowa/i);
      const submitBtn = screen.getByRole("button", { name: "Utwórz cel" });

      expect(nameInput.className).toContain("min-h-[44px]");
      expect(targetInput.className).toContain("min-h-[44px]");
      expect(submitBtn.className).toContain("min-h-[44px]");
      expect(submitBtn.className).toContain("focus-visible:ring-focus-ring");

      fireEvent.change(nameInput, { target: { value: "Wakacje 2027" } });
      fireEvent.change(targetInput, { target: { value: "8500" } });
      fireEvent.click(submitBtn);

      expect(onSave).toHaveBeenCalledWith({
        name: "Wakacje 2027",
        target: 8500,
      });
      expect(onClose).toHaveBeenCalled();
    });

    it("does not submit if target is invalid or non-positive", () => {
      const onSave = vi.fn();
      render(<GoalModal isOpen={true} onClose={vi.fn()} onSave={onSave} />);

      const nameInput = screen.getByLabelText(/Nazwa celu/i);
      const targetInput = screen.getByLabelText(/Kwota docelowa/i);
      const submitBtn = screen.getByRole("button", { name: "Utwórz cel" });

      fireEvent.change(nameInput, { target: { value: "Poduszka" } });
      fireEvent.change(targetInput, { target: { value: "0" } });
      fireEvent.click(submitBtn);

      expect(onSave).not.toHaveBeenCalled();
    });
  });

  describe("GoalDepositModal", () => {
    it("renders goal deposit header, close button, and handles close", () => {
      const onClose = vi.fn();
      render(
        <GoalDepositModal
          isOpen={true}
          goalName="Wakacje 2027"
          onClose={onClose}
          onSave={vi.fn()}
        />
      );

      expect(screen.getByText("Transfer Celu")).toBeTruthy();
      expect(screen.getByText("Transfer: Wakacje 2027")).toBeTruthy();

      const closeBtn = screen.getByRole("button", { name: "Zamknij" });
      expect(closeBtn).toBeTruthy();
      expect(closeBtn.className).toContain("min-h-[44px]");
      expect(closeBtn.className).toContain("min-w-[44px]");
      expect(closeBtn.className).toContain("focus-visible:ring-focus-ring");

      fireEvent.click(closeBtn);
      expect(onClose).toHaveBeenCalled();
    });

    it("handles deposits with 44px touch targets", () => {
      const onSave = vi.fn();
      const onClose = vi.fn();
      render(
        <GoalDepositModal
          isOpen={true}
          goalName="Wakacje 2027"
          onClose={onClose}
          onSave={onSave}
        />
      );

      const amountInput = screen.getByLabelText(/Kwota/i);
      const submitBtn = screen.getByRole("button", { name: "Zapisz wpłatę" });

      expect(amountInput.className).toContain("min-h-[44px]");
      expect(submitBtn.className).toContain("min-h-[44px]");
      expect(submitBtn.className).toContain("focus-visible:ring-focus-ring");

      fireEvent.change(amountInput, { target: { value: "500" } });
      fireEvent.click(submitBtn);

      expect(onSave).toHaveBeenCalledWith(500);
      expect(onClose).toHaveBeenCalled();
    });

    it("saves a withdrawal as a negative amount and never above the saved sum", () => {
      const onSave = vi.fn();
      render(<GoalDepositModal isOpen={true} goalName="Wakacje" saved={300} target={1000} onClose={vi.fn()} onSave={onSave} />);

      fireEvent.click(screen.getByRole("button", { name: "Wypłata" }));
      fireEvent.change(screen.getByLabelText(/Kwota/i), { target: { value: "300.01" } });
      expect(screen.getByText(/najwyżej/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Zapisz wypłatę" }));
      expect(onSave).not.toHaveBeenCalled();

      fireEvent.change(screen.getByLabelText(/Kwota/i), { target: { value: "120.50" } });
      fireEvent.click(screen.getByRole("button", { name: "Zapisz wypłatę" }));
      expect(onSave).toHaveBeenCalledWith(-120.5);
    });

    it("warns, without blocking, when a deposit leaves nothing to spend", () => {
      const onSave = vi.fn();
      render(
        <GoalDepositModal isOpen={true} goalName="Wakacje" saved={0} getSafeToSpendAfter={(amount) => 100 - amount} onClose={vi.fn()} onSave={onSave} />
      );
      fireEvent.change(screen.getByLabelText(/Kwota/i), { target: { value: "50" } });
      expect(screen.queryByText(/kwota do wydania spadnie/)).toBeNull();
      fireEvent.change(screen.getByLabelText(/Kwota/i), { target: { value: "150" } });
      expect(screen.getByText(/kwota do wydania spadnie/)).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Zapisz wpłatę" }));
      expect(onSave).toHaveBeenCalledWith(150);
    });
  });

  it("GoalModal edits an existing goal with a deadline in its own currency", () => {
    const onSave = vi.fn();
    render(
      <GoalModal
        isOpen={true}
        onClose={vi.fn()}
        onSave={onSave}
        currency="EUR"
        initialData={{ id: "g1", name: "Wakacje", target: 1000, targetDate: "2999-06-01" }}
      />
    );
    expect(screen.getByLabelText("Kwota docelowa (EUR)")).toBeTruthy();
    fireEvent.change(screen.getByLabelText(/Termin/), { target: { value: "2999-07-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(onSave).toHaveBeenCalledWith({ name: "Wakacje", target: 1000, targetDate: "2999-07-01" });
  });
});
