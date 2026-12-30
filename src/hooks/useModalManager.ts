import { useState, useCallback } from "react";
import { ModalState, ModalType, OpenModal } from "../uiTypes";

export function useModalManager() {
  const [modalState, setModalState] = useState<ModalState>({ type: null });

  const openModal: OpenModal = useCallback((type, ...[payload]) => {
    setModalState({ type, payload } as ModalState);
  }, []);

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
