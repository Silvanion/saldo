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

// Zwraca dane bez zapisanych wpisów na platformach, które nie obsługują biometrii.
function purgeUnsupportedProfilePins(platform, data) {
  if (canStoreProfilePin(platform)) return data;
  return {};
}

module.exports = { canStoreProfilePin, isBiometricsAvailable, purgeUnsupportedProfilePins };
