import React from "react";
import { AppProvider } from "./app/providers/AppContext";
import { AppContent } from "./app/AppContent";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { DeviceVaultGate } from "./components/auth/DeviceVaultGate";

export default function App() {
  return (
    <ErrorBoundary>
      <DeviceVaultGate>
        <AppProvider>
          <AppContent />
        </AppProvider>
      </DeviceVaultGate>
    </ErrorBoundary>
  );
}
