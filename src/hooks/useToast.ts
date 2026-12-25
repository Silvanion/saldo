import { useState, useCallback } from "react";
import { HapticsService } from "../services/HapticsService";

export type ToastType = "success" | "error" | "info";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export type ShowToast = (message: string, type?: ToastType, action?: ToastAction) => void;

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
  action?: ToastAction;
}

export const useToast = () => {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const showToast: ShowToast = useCallback(
    (message: string, type: ToastType = "info", action?: ToastAction) => {
      const trimmed = message.trim();
      if (!trimmed) return;

      const id = Math.random().toString(36).substring(2, 9);

      if (type === "success") {
        void HapticsService.success();
      } else if (type === "error") {
        void HapticsService.error();
      } else {
        void HapticsService.lightImpact();
      }

      setToasts((current) => {
        // Nie powtarzaj takiego samego komunikatu, chyba że niesie własne „Cofnij”.
        if (!action && current.some((t) => t.message === trimmed && t.type === type)) {
          return current;
        }
        return [...current, { id, message: trimmed, type, ...(action ? { action } : {}) }];
      });

      setTimeout(() => {
        dismissToast(id);
      }, action ? 10000 : 5000);
    },
    [dismissToast]
  );

  return { toasts, showToast, dismissToast };
};
