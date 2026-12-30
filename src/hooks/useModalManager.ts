import { useState, useCallback } from "react";
import { ModalState, ModalType } from "../uiTypes";

export function useModalManager() {
  const [modalState, setModalState] = useState<ModalState>({ type: null });

  function openModal(type: "transaction", payload?: import("../types").Transaction | Partial<import("../types").Transaction>): void;
  function openModal(type: "payment", payload?: import("../types").Payment | Partial<import("../types").Payment>): void;
  function openModal(type: "payPayment", payload: import("../types").Payment): void;
  function openModal(type: "goal", payload?: Partial<import("../types").Goal>): void;
  function openModal(type: "profile" | "pin" | "budget" | "changelog" | "smartRulesManager" | "financialSkills" | "dataAuditor" | "bugReport" | "tour"): void;
  function openModal(type: "goalDeposit", payload: { goal: import("../types").Goal; direction: "deposit" | "withdraw" }): void;
  function openModal(type: "calendarReminder", payload?: import("../types").Payment | Partial<import("../types").Payment>): void;
  function openModal(type: "confirm", payload: import("../uiTypes").ConfirmPayload): void;
  function openModal(type: "exportReports", payload?: { initialTab?: "pdf" | "csv" | "backup" }): void;
  function openModal(type: "financialStory", payload?: { year?: number; monthIdx?: number }): void;
  function openModal(type: "b2bTax", payload?: { initialRevenue?: number; initialCosts?: number }): void;
  function openModal(type: ModalType, payload?: any): void;
  function openModal(type: ModalType, payload?: any) {
    setModalState((type ? { type, payload } : { type: null }) as ModalState);
  }

  const closeModal = useCallback(() => {
    setModalState({ type: null });
  }, []);

  const isOpen = useCallback((type: ModalType) => modalState.type === type, [modalState.type]);

  return {
    modalState,
    openModal,
    closeModal,
    isOpen
  };
}
