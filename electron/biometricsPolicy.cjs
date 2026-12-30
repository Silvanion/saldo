// Polityka biometrii/przechowywania sekretów (audyt SEC-07).
//
// Na Windows Electron nie ma API monitu Windows Hello, więc PIN profilu odszyfrowywany samym DPAPI
// wracałby do renderera bez żadnego pytania — dostępny dla każdego kodu w oknie aplikacji. Dlatego
// PIN profilu jest przechowywany wyłącznie na macOS (z Touch ID). Moduły AI/SecurityVault zostały
// usunięte, więc na platformach bez Touch ID nie przechowujemy w biometrics.json żadnych wpisów.

function canStoreProfilePin(platform) {
  return platform === "darwin";
}

function isBiometricsAvailable({ platform, canPromptTouchID, encryptionAvailable }) {
  return platform === "darwin" && Boolean(canPromptTouchID) && Boolean(encryptionAvailable);
}

// Zwraca dane bez zapisanych wpisów na platformach, które nie obsługują biometrii. Na macOS zostają PIN-y profili,
// a znikają klucze usług AI z wersji, które je miały: nic ich już nie czyta.
function purgeUnsupportedProfilePins(platform, data) {
  if (!canStoreProfilePin(platform)) return {};
  return Object.fromEntries(Object.entries(data).filter(([key]) => !key.startsWith("saldo_vault_sec_")));
}

module.exports = { canStoreProfilePin, isBiometricsAvailable, purgeUnsupportedProfilePins };
