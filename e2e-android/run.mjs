// Próba zbudowanego APK (debug) na emulatorze: prawdziwy WebView, Keystore i okna systemu.
// Użycie: node e2e-android/run.mjs <stary.apk> <nowy.apk> <katalog na zrzuty>
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { _android } from "playwright";
import { expect } from "@playwright/test";

// Gniazdo do WebView zamkniętego przez system rzuca poza obietnicą i przerwałoby całą próbę. Krok i tak to wykryje.
process.on("uncaughtException", (e) => {
  if (!["EPIPE", "ECONNRESET"].includes(e.code)) throw e;
  console.log(`  GNIAZDO: ${e.code}`);
});

const [oldApk, newApk, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const PKG = "com.saldo.app";
const PIN = "1234";
const adbRaw = (...args) => execFileSync("adb", args, { encoding: "utf8", maxBuffer: 64e6, timeout: 60_000 });
const adb = (...args) => adbRaw("shell", ...args);
const tryAdb = (...args) => { try { return adb(...args); } catch (e) { return `ERR ${e.message}`; } };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, fn, ms = 20_000) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await Promise.resolve().then(fn).catch(() => null);
    if (v) return v;
    if (Date.now() > end) throw new Error(`Nie doczekano: ${what}`);
    await sleep(400);
  }
};

const results = [];
let shot = 0;
const capture = (name) => {
  const file = `${outDir}/${String(++shot).padStart(2, "0")}-${name.replace(/[^a-z0-9]+/gi, "-").slice(0, 50)}.png`;
  try { writeFileSync(file, execFileSync("adb", ["exec-out", "screencap", "-p"], { maxBuffer: 64e6, timeout: 30_000 })); } catch { /* zrzut jest dodatkiem */ }
};
async function step(name, fn) {
  const t = Date.now();
  if (results.length && results[0][0] !== "OK") return; // bez działającego startu reszta tylko czeka
  try {
    const note = await Promise.race([fn(), sleep(90_000).then(() => { throw new Error("krok dłuższy niż 90 s"); })]);
    results.push(["OK", name, note ?? ""]);
  } catch (e) {
    // Co widać w samym Saldo: zrzut dostępności bywa pusty.
    const view = await app().then((page) => page.locator("body").innerText({ timeout: 2000 })).catch(() => "");
    console.log("  SALDO:", view.replace(/\s+/g, " ").slice(0, 200));
    results.push(["BŁĄD", name, String(e.message).split("\n").slice(0, 6).join(" | ")]);
    try { console.log("  LOG:", adbRaw("logcat", "-d", "-t", "1500").split("\n").filter((l) => /com\.saldo\.app|AndroidRuntime/.test(l) && !/uiautomator/i.test(l)).slice(-14).map((l) => "    " + l.slice(0, 220)).join("\n")); } catch { /* */ }
    try { console.log("  OKNO:", focus().replace(/\s+/g, " ").slice(0, 160)); console.log("  EKRAN:", dump().match(/(?:text|content-desc)="[^"]+"/g)?.slice(0, 25).join(" ")); } catch { /* */ }
  }
  // Nieudany krok nie może zostawić następnym włączonych okien o awariach.
  tryAdb("settings put global hide_error_dialogs 1");
  capture(name);
  const [s, , n] = results.at(-1);
  console.log(`[${s}] ${name} (${Math.round((Date.now() - t) / 1000)} s) ${n}`);
}

// --- System ---
// Po „nie odpowiada” dumpsys zaczyna od zapisanego wtedy stanu okien. Bieżący jest na końcu.
const focus = () => tryAdb("dumpsys window | grep -E 'mCurrentFocus|mFocusedApp' | tail -n 2");
const promptOpen = () => {
  const f = focus();
  return /BiometricPrompt|ConfirmDeviceCredential|ConfirmLock|AuthCredential|BiometricUI|ConfirmDevice/i.test(f) || /Auth.*Dialog/i.test(f);
};
const dump = () => { adb("uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; true"); return adb("cat /sdcard/ui.xml"); };
const tapText = async (regex, ms = 15_000) => until(`przycisk ${regex}`, () => {
  for (const node of dump().match(/<node [^>]+>/g) ?? []) {
    const label = `${node.match(/ text="([^"]*)"/)?.[1] ?? ""}\n${node.match(/content-desc="([^"]*)"/)?.[1] ?? ""}`;
    const b = node.match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/);
    if (b && label.split("\n").some((l) => regex.test(l))) {
      adb(`input tap ${(+b[1] + +b[3]) >> 1} ${(+b[2] + +b[4]) >> 1}`);
      return true;
    }
  }
  return false;
}, ms);
async function confirmWithPin(pin = PIN) {
  await until("okno potwierdzenia blokady ekranu", promptOpen);
  // Z zapisanym odciskiem okno zaczyna od czytnika, a PIN jest za przyciskiem.
  if (fingerprint) { await sleep(1500); await tapText(/^Use PIN$/i, 6000); await sleep(1500); }
  for (let i = 0; i < 4; i++) {
    await sleep(1500);
    if (!promptOpen()) return;
    // Android 16 nie zawsze ustawia fokus w polu PIN-u sam.
    if (i > 0) await tapText(/^(PIN area|Use PIN)$/i, 1500).catch(() => {});
    if (i > 0) await sleep(1200);
    adb(`input text ${pin}`);
    adb("input keyevent 66");
    if (await until("zamknięcie okna", () => !promptOpen(), 5000).catch(() => false)) return;
  }
  throw new Error("Okno potwierdzenia nie przyjęło PIN-u");
}

/** Zdarzenia Saldo z logu: powroty, prośby o odblokowanie, błędy. */
function saldoLog() {
  const pid = tryAdb(`pidof ${PKG}`).trim();
  const lines = adbRaw("logcat", "-d", "-t", "6000").split("\n")
    .filter((l) => (l.split(/\s+/)[2] === pid && !/EGL_emulation|local request|To native|Handling|"secret"/.test(l)) || /Biometric|AuthController|ActivityTaskManager|InputDispatcher|\bANR\b/.test(l));
  return `  ZDARZENIA (pid ${pid}):\n${lines.slice(-90).map((l) => "    " + l.slice(0, 230)).join("\n")}`;
}

// --- WebView ---
let device;
let fingerprint = false;
const launch = () => adb(`am start -W -n ${PKG}/.MainActivity -a android.intent.action.MAIN -c android.intent.category.LAUNCHER`);
const stop = () => adb(`am force-stop ${PKG}`);
async function app() {
  // Po restarcie procesu Playwright oddaje nowy WebView; stary bywa jeszcze na liście.
  return until("WebView aplikacji", async () => {
    const pid = tryAdb(`pidof ${PKG}`).trim();
    const view = device.webViews().find((w) => String(w.pid()) === pid);
    if (!view) return null;
    const page = await view.page();
    page.setDefaultTimeout(8_000);
    await page.evaluate(() => 1);
    return page;
  }, 40_000);
}
const title = (page) => page.locator("#vault-title").innerText({ timeout: 1000 }).catch(() => "");
const opened = async (page) => until("otwarta aplikacja", async () => (await page.locator("#app-root-shell").count()) > 0, 30_000);
const plain = async (loc) => (await loc.innerText()).replace(/\s+/g, " ");
/** Android zamyka aplikacje korzystające z czcionek Usług Google, gdy ich proces się restartuje. */
const closedWithGoogle = () => adbRaw("logcat", "-d").split("\n").filter((l) => /Killing \d+:com\.saldo\.app.*com\.google\.android\.gms.* in dying proc/.test(l)).length;
async function unlockFromStart() {
  const before = closedWithGoogle();
  launch();
  await until("okno potwierdzenia blokady ekranu", promptOpen).catch((e) => {
    // Ponowny start tylko wtedy, gdy log potwierdza takie zamknięcie. Każdy inny brak okna to błąd.
    if (closedWithGoogle() === before) throw e;
    console.log("  Android zamknął Saldo razem z Usługami Google; uruchamiam ponownie");
    launch();
  });
  await confirmWithPin();
  const page = await app();
  await opened(page);
  return page;
}
const TABS = { settings: "settings", budget: "plan", payments: "plan", goals: "plan", netWorth: "wealth", debts: "wealth", dashboard: "start", transactions: "transactions", analysis: "analysis", help: "settings" };
async function go(page, view, tab) {
  // Na wąskim ekranie Ustawienia otwiera przycisk na belce, a nie dolne menu.
  const nav = page.locator(`#bottom-nav-${TABS[view]}`);
  if (await nav.isVisible().catch(() => false)) await nav.click(); else await page.locator("#btn-mobile-settings").click();
  if (["plan", "wealth", "settings"].includes(TABS[view])) await page.locator(`#tab-${view}`).click();
  if (tab) {
    const back = page.locator("#btn-settings-back");
    if (await back.isVisible().catch(() => false)) await back.click();
    await page.locator(`#btn-settings-tab-${tab}`).click();
  }
}

let recoveryKey = "";
const sdk = Number(adb("getprop ro.build.version.sdk").trim());
console.log(`Android ${adb("getprop ro.build.version.release").trim()} (API ${sdk}), WebView: ${tryAdb("dumpsys webviewupdate | grep 'Current WebView'").trim()}`);
// hide_error_dialogs: okno „Pixel Launcher nie odpowiada” zasłaniało Saldo. Awarie samego Saldo widać w logu, a krok i tak się wtedy nie uda.
tryAdb("settings put global hide_error_dialogs 1; settings put global window_animation_scale 0; settings put global transition_animation_scale 0; settings put global animator_duration_scale 0; settings put secure show_ime_with_hard_keyboard 0; svc power stayon true");
[device] = await _android.devices();
device.setDefaultTimeout(30_000);
await until("spokój Usług Google po starcie", async () => { const a = tryAdb("pidof com.google.android.gms.persistent").trim(); await sleep(20_000); return a && a === tryAdb("pidof com.google.android.gms.persistent").trim(); }, 120_000).catch(() => {});
adb("logcat -c");

await step("1.9.1: instalacja i start bez blokady ekranu", async () => {
  adbRaw("install", "-r", "-t", oldApk);
  launch();
  const page = await app();
  await expect(page.locator("#vault-title")).toHaveText("Włącz blokadę ekranu", { timeout: 30_000 });
});

await step("1.9.1: założenie skarbca pod blokadą ekranu", async () => {
  adb(`locksettings set-pin ${PIN}`);
  let page = await app();
  await page.getByRole("button", { name: "Sprawdź ponownie" }).click();
  await expect(page.locator("#vault-title")).toHaveText("Zaszyfruj dane na tym telefonie");
  await page.getByRole("button", { name: "Dalej" }).click();
  await confirmWithPin();
  await expect(page.locator("#vault-title")).toHaveText("Zapisz klucz odzyskiwania");
  recoveryKey = (await page.getByTestId("recovery-key").innerText()).trim();
  await page.getByLabel(/Zapisałem klucz/).check();
  await page.getByLabel(/drugą grupę/).fill(recoveryKey.split("-")[1]);
  await page.getByRole("button", { name: "Zaszyfruj dane" }).click();
  await page.locator("#btn-onboarding-start").waitFor({ timeout: 30_000 });
});

await step("1.9.1: profil, konto i wydatek", async () => {
  const page = await app();
  await page.locator("#btn-onboarding-start").click();
  await page.locator("#input-onboarding-name").fill("Profil z 1.9.1");
  await page.locator("#btn-onboarding-profile-next").click();
  await page.locator("#btn-tour-skip").click();
  await opened(page);
  await go(page, "settings", "accounts");
  if (await page.locator("#btn-open-add-account").isVisible()) await page.locator("#btn-open-add-account").click();
  await page.locator("#input-account-name").fill("Konto osobiste");
  await page.locator("#input-account-balance").fill("5000,50");
  await page.locator("#btn-save-new-account").click();
  await page.locator("[id^=account-balance-]").first().waitFor();
  await go(page, "transactions");
  await addExpense(page, "Zakupy sprzed aktualizacji", "19,99");
  await sleep(1500);
});

async function addExpense(page, name, amount) {
  if (!(await page.locator("#tx-modal").isVisible().catch(() => false))) await page.locator("#btn-quick-add-fab").click();
  // Jak palcem: pole ma type=number, więc przecinek przechodzi przez klawiaturę, a nie przez fill().
  await page.locator("#input-tx-amount").click();
  await page.keyboard.type(amount);
  const typed = await page.locator("#input-tx-amount").inputValue();
  if (typed !== amount.replace(",", ".")) { console.log(`  KWOTA: wpisano ${amount}, pole ma "${typed}"`); await page.locator("#input-tx-amount").fill(amount.replace(",", ".")); }
  await page.locator("#input-tx-name").fill(name);
  await page.locator("#btn-tx-submit").click();
  await page.locator("#input-tx-amount").waitFor({ state: "detached" });
  // Pytanie o regułę kategorii czeka na wybór.
  const dismiss = page.locator("#btn-dismiss-smart-rule-suggestion");
  if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
}

await step("Aktualizacja 1.9.1 do nowej wersji zachowuje dane", async () => {
  stop();
  adbRaw("install", "-r", "-t", newApk);
  const page = await unlockFromStart();
  await go(page, "transactions");
  await page.locator("*:visible", { hasText: /^Zakupy sprzed aktualizacji$/ }).first().waitFor();
  await go(page, "settings", "accounts");
  return `stan konta: ${await plain(page.locator("[id^=account-balance-]").first())}`;
});

await step("Anulowanie potwierdzenia i ponowne odblokowanie", async () => {
  stop();
  launch();
  await until("okno potwierdzenia", promptOpen);
  await sleep(1000);
  for (let i = 0; i < 3 && promptOpen(); i++) { adb("input keyevent 4"); await sleep(1000); }
  const page = await app();
  await expect(page.locator("#vault-title")).toHaveText("Odblokuj Saldo");
  if (await page.locator("#app-root-shell").count()) throw new Error("Aplikacja widoczna mimo anulowania");
  await page.getByRole("button", { name: "Odblokuj", exact: true }).click();
  await confirmWithPin();
  await opened(page);
});

// Okno systemu nad Saldo, takie jak „Pixel Launcher nie odpowiada”. Daje je na żądanie awaria innej aplikacji.
// Przy drugiej awarii tej samej aplikacji w krótkim czasie system okna nie pokazuje, więc każdy krok psuje inną.
const SYSTEM_DIALOG = /^(Close app|Wait|OK)$/i; // nie „App info”, bo otwiera Ustawienia
const SYSTEM_DIALOG_TEXT = /keeps stopping|has stopped|isn.t responding/i;
const OTHER_APPS = ["android.settings.SETTINGS", "android.intent.action.DIAL", "android.intent.action.SHOW_ALARMS"];
/** Także wtedy, gdy okno leży pod oknem odcisku palca (Android 13); zrzut dostępności pokazuje tylko okno na wierzchu. */
const systemDialogOpen = () => /Application (Error|Not Responding)/.test(tryAdb("dumpsys window windows | grep -E 'Window #'"));
/** Uruchamia inną aplikację tuż przed Saldo: poprzedniej aplikacji system nie zamraża, więc da się wywołać jej awarię. */
async function openOtherApp() {
  const action = OTHER_APPS.shift();
  adb(`am start -W -a ${action}`);
  await sleep(1500);
  const name = focus().match(/mFocusedApp=.* ([\w.]+)\/[\w.$]+/)?.[1];
  if (!name || name === PKG) throw new Error(`Nie otworzyła się aplikacja ${action}`);
  return name;
}
async function coverWithSystemDialog(name) {
  tryAdb("settings put global hide_error_dialogs 0; settings put global show_first_crash_dialog 1; settings put secure anr_show_background 1");
  await sleep(1500);
  tryAdb(`am crash ${name}`);
  await until(`okno systemu o awarii ${name}`, systemDialogOpen, 20_000);
  capture("okno-systemu-nad-Saldo");
}
async function closeSystemDialog() {
  await tapText(SYSTEM_DIALOG);
  await until("zamknięcie okna systemu", () => !systemDialogOpen());
  tryAdb("settings put global hide_error_dialogs 1");
}
/** Po zasłonięciu okno potwierdzenia może czekać dalej albo zniknąć. Wtedy musi działać przycisk „Odblokuj”. */
async function unlockAfterCover() {
  const page = await app();
  const isWaiting = await until("okno potwierdzenia", promptOpen, 4000).catch(() => false);
  if (!isWaiting) {
    await expect(page.locator("#vault-title")).toHaveText("Odblokuj Saldo");
    await page.getByRole("button", { name: "Odblokuj", exact: true }).click();
  }
  await confirmWithPin();
  await opened(page);
  await go(page, "transactions");
  await page.locator("*:visible", { hasText: /^Zakupy sprzed aktualizacji$/ }).first().waitFor();
  return isWaiting ? "okno potwierdzenia czekało" : "zadziałał przycisk „Odblokuj”";
}

await step("Okno systemu zasłania odblokowanie: po zamknięciu Saldo się otwiera", async () => {
  stop();
  const other = await openOtherApp();
  launch();
  await until("okno potwierdzenia", promptOpen);
  await sleep(1000);
  await coverWithSystemDialog(other);
  // Android 13 kładzie je pod oknem odcisku palca, a Android 16 na wierzchu.
  const isOnTop = SYSTEM_DIALOG_TEXT.test(dump());
  if (isOnTop) await closeSystemDialog();
  const note = await unlockAfterCover();
  if (!isOnTop) await closeSystemDialog();
  return `okno systemu ${isOnTop ? "na wierzchu" : "pod oknem potwierdzenia"}; ${note}`;
});

await step("Okno systemu otwarte przed startem Saldo nie psuje odblokowania", async () => {
  stop();
  const other = await openOtherApp();
  await coverWithSystemDialog(other);
  launch();
  await sleep(4000);
  const isOnTop = SYSTEM_DIALOG_TEXT.test(dump());
  if (isOnTop) await closeSystemDialog();
  const note = await unlockAfterCover();
  if (!isOnTop && systemDialogOpen()) await closeSystemDialog();
  return note;
});

await step("Okno systemu nad otwartym Saldo nie kasuje wpisywanego wydatku", async () => {
  stop();
  const other = await openOtherApp();
  const page = await unlockFromStart();
  await page.locator("#btn-quick-add-fab").click();
  await page.locator("#tx-modal input[type=number]").first().fill("12.34");
  await coverWithSystemDialog(other);
  await closeSystemDialog();
  await sleep(1000);
  await expect(page.locator("#tx-modal input[type=number]").first()).toHaveValue("12.34");
  await page.locator("#close-tx-modal").click();
});

await step("Zły PIN ekranu nie otwiera Saldo", async () => {
  stop();
  launch();
  await until("okno potwierdzenia", promptOpen);
  await sleep(1000);
  adb("input text 9999"); adb("input keyevent 66");
  await sleep(2000);
  const page = await app();
  if (await page.locator("#app-root-shell").count()) throw new Error("Otwarte po złym PIN-ie");
  await confirmWithPin();
  await opened(page);
});

await step("Blokada od razu po zminimalizowaniu", async () => {
  let page = await app();
  await go(page, "settings", "security");
  await page.locator("#select-lock-after-leave").selectOption("0");
  await sleep(500);
  // Powrót w różnych chwilach: blokowanie trwa jeszcze albo dawno się skończyło.
  // Dwa ostatnie razy ekran główny startuje od nowa po awarii: przy takich próbach okno raz się nie pokazało.
  const launcher = tryAdb("cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME").trim().split("\n").pop().split("/")[0];
  for (const [i, awayMs] of [2500, 300, 700, 1200, 1800, 2500, 2500, 2500].entries()) {
    if (i >= 6) { tryAdb(`am crash ${launcher}`); await sleep(500); }
    adb("input keyevent 3");
    await sleep(awayMs);
    launch();
    try {
      await until(`okno potwierdzenia po powrocie po ${awayMs} ms`, promptOpen);
    } catch (e) {
      // Bardzo szybki powrót: Android nie zdążył zdjąć Saldo z ekranu, więc nie było czego blokować.
      if (await page.locator("#app-root-shell").count()) {
        const lastEvent = adbRaw("logcat", "-d").split("\n").filter((l) => /AppPresence.*Notifying|DeviceVault, methodName: unlock/.test(l)).at(-1) ?? "";
        if ((awayMs < 2500 || i >= 6) && /methodName: unlock/.test(lastEvent)) { console.log(`  ${awayMs} ms: Saldo nie zeszło z ekranu`); continue; }
      }
      console.log(saldoLog());
      await page.getByRole("button", { name: "Odblokuj", exact: true }).click().catch((err) => console.log("  PRZYCISK:", String(err.message).split("\n")[0]));
      console.log("  Po stuknięciu „Odblokuj” okno:", Boolean(await until("okno", promptOpen, 5000).catch(() => false)));
      throw e;
    }
    if (await page.locator("#app-root-shell").count()) throw new Error("Dane widoczne pod oknem potwierdzenia");
    await confirmWithPin();
    page = await app();
    await opened(page);
    await sleep(1500);
  }
});

await step("Wszystkie widoki otwierają się bez błędu", async () => {
  stop();
  const page = await unlockFromStart();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const wide = [];
  for (const view of ["dashboard", "transactions", "budget", "payments", "goals", "netWorth", "debts", "analysis", "settings", "help"]) {
    await go(page, view);
    await sleep(700);
    if (await page.getByText(/Coś poszło nie tak|Wystąpił błąd/).count()) errors.push(`${view}: ekran błędu`);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    if (over > 1) wide.push(`${view} +${over}px`);
    capture(`widok-${view}`);
  }
  if (errors.length || wide.length) throw new Error([...errors, ...wide].join("; "));
});

await step("Skrót „Dodaj wydatek” otwiera formularz po odblokowaniu", async () => {
  stop();
  adb(`am start -n ${PKG}/.MainActivity -a ${PKG}.ADD_EXPENSE`);
  await confirmWithPin();
  const page = await app();
  await page.locator("#tx-modal").waitFor();
  await addExpense(page, "Wydatek ze skrótu", "7,50");
  await go(page, "transactions");
  await page.locator("*:visible", { hasText: /^Wydatek ze skrótu$/ }).first().waitFor();
});

await step("Kafelek szybkich ustawień otwiera formularz", async () => {
  stop();
  tryAdb(`cmd statusbar add-tile ${PKG}/.QuickExpenseTileService`);
  await sleep(1500);
  tryAdb("cmd statusbar expand-settings");
  await sleep(1500);
  tryAdb(`cmd statusbar click-tile ${PKG}/.QuickExpenseTileService`);
  await sleep(1500);
  await confirmWithPin();
  const page = await app();
  await page.locator("#tx-modal").waitFor();
  await page.locator("#close-tx-modal").click();
});

await step("„Udostępnij” z plikiem CSV otwiera import i zapisuje", async () => {
  const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  writeFileSync("/tmp/wyciag.csv", `Data;Kwota;Tytuł\n${day(3)};-48,20;Apteka z wyciągu\n${day(2)};-131,45;Paliwo z wyciągu\n`);
  adbRaw("push", "/tmp/wyciag.csv", "/sdcard/Download/wyciag.csv");
  tryAdb("am broadcast -a android.intent.action.MEDIA_SCANNER_SCAN_FILE -d file:///sdcard/Download/wyciag.csv");
  tryAdb("content call --uri content://media --method scan_volume --arg external_primary");
  const id = await until("plik w MediaStore", () => adb(`content query --uri content://media/external/file --projection _id:_display_name | grep wyciag.csv`).match(/_id=(\d+)/)?.[1]);
  stop();
  const uri = `content://media/external/file/${id}`;
  adb(`am start -n ${PKG}/.MainActivity -a android.intent.action.SEND -t text/csv -d ${uri} --eu android.intent.extra.STREAM ${uri} --grant-read-uri-permission`);
  await confirmWithPin();
  const page = await app();
  await page.locator("#import-modal-title").waitFor();
  const preview = page.getByRole("button", { name: /podgląd/i });
  if (await preview.isVisible().catch(() => false)) await preview.click();
  await page.locator("#btn-confirm-import").waitFor();
  // Konto z 1.9.1 nie ma dnia stanu, więc import musi o niego zapytać.
  await page.locator("#input-import-balance-date").waitFor();
  if (await page.locator("#btn-confirm-import").isEnabled()) throw new Error("Import nie czeka na dzień stanu konta");
  await page.locator("#input-import-balance-date").fill(day(1));
  capture("podglad-importu");
  await page.locator("#btn-confirm-import").click();
  await go(page, "transactions");
  await page.locator("*:visible", { hasText: /^Apteka z wyciągu$/ }).first().waitFor();
});

await step("Kopia automatyczna w wybranym folderze", async () => {
  adb("mkdir -p /sdcard/Documents/KopieSaldo");
  stop();
  const page = await unlockFromStart();
  await go(page, "settings", "backup");
  await page.locator("#phone-backup-card").getByRole("button", { name: "Wybierz folder" }).click();
  await sleep(2500);
  adb("input keyevent 0");
  // Okno zaczyna w różnych miejscach zależnie od wersji systemu.
  for (const name of [/^Documents$/, /^KopieSaldo$/]) await tapText(name, 8000).catch(() => {});
  await tapText(/^(use this folder|allow access.*)$/i);
  await tapText(/^allow$/i);
  if (await until("odpowiedź aplikacji", async () => promptOpen() || (await page.getByRole("button", { name: "Zmień folder" }).count()) > 0, 20_000) && promptOpen()) await confirmWithPin();
  await page.getByRole("button", { name: "Zmień folder" }).waitFor();
  const file = await until("plik kopii", () => adb("find /sdcard/Documents /sdcard/Download -name 'saldo-auto-*'").trim());
  const json = adb(`cat '${file.split("\n")[0]}'`);
  if (/Zakupy sprzed|Apteka z wyci/.test(json)) throw new Error("Kopia zawiera jawne nazwy operacji");
  return `${file}, ${json.length} B, bez jawnych nazw`;
});

await step("Kursy NBP przez natywny HTTP", async () => {
  const page = await app();
  const res = await page.evaluate(async () => {
    const r = await window.Capacitor.Plugins.CapacitorHttp.get({ url: "https://api.nbp.pl/api/exchangerates/rates/a/eur/?format=json", connectTimeout: 10000, readTimeout: 10000 });
    return { status: r.status, mid: r.data?.rates?.[0]?.mid };
  });
  if (res.status !== 200 || !(res.mid > 0)) throw new Error(JSON.stringify(res));
  return `EUR ${res.mid}`;
});

await step("Przypomnienia o rachunkach: zgoda systemu", async () => {
  stop();
  const page = await unlockFromStart();
  await go(page, "payments");
  await page.locator("label", { has: page.locator("#toggle-payment-reminders") }).click();
  if (sdk >= 33) await tapText(/^allow$/i);
  await sleep(1500);
  if (promptOpen()) await confirmWithPin();
  const alert = await page.locator("#phone-reminders-card [role=alert]").count();
  if (alert) throw new Error(await page.locator("#phone-reminders-card [role=alert]").innerText());
  await expect(page.locator("#phone-reminders-card")).toContainText("zezwól Saldo na autostart");
});

await step("Odcisk palca odblokowuje Saldo", async () => {
  if (sdk < 30) return "pominięte: na Androidzie 10 i starszym Saldo używa ekranu blokady systemu";
  stop();
  adb("am start -a android.settings.FINGERPRINT_ENROLL");
  await sleep(2500);
  adb(`input text ${PIN}`); adb("input keyevent 66");
  await sleep(2500);
  const press = (re) => tapText(re, 6000).catch(() => {});
  for (let i = 0; i < 3; i++) await press(/^(more|i agree|agree|next|start|continue)$/i);
  for (let i = 0; i < 14; i++) { try { adbRaw("emu", "finger", "touch", "1"); await sleep(500); adbRaw("emu", "finger", "remove"); } catch { /* */ } await sleep(500); }
  capture("rejestracja-odcisku");
  await press(/^done$/i);
  const n = tryAdb("dumpsys fingerprint | grep -oE '\"count\":[0-9]+' | head -1");
  if (!/[1-9]/.test(n)) throw new Error(`Nie udało się zarejestrować odcisku w emulatorze (${n.trim()})`);
  fingerprint = true;
  launch();
  await until("okno odcisku", promptOpen);
  await sleep(1500);
  capture("okno-odcisku");
  adbRaw("emu", "finger", "touch", "1"); await sleep(400); adbRaw("emu", "finger", "remove");
  const page = await app();
  await opened(page);
});

await step("Obrót ekranu i duża czcionka nie psują widoku", async () => {
  // Zmiana wielkości czcionki tworzy ekran Androida od nowa, więc Saldo prosi o potwierdzenie.
  stop();
  adb("settings put system font_scale 1.3");
  await sleep(1500);
  const page = await unlockFromStart();
  await go(page, "dashboard");
  const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  capture("czcionka-130");
  adb("settings put system font_scale 1.0");
  if (over > 1) throw new Error(`poziome przewijanie ${over}px`);
});

await step("Wyłączenie blokady ekranu: klucz odzyskiwania otwiera dane", async () => {
  stop();
  adb(`locksettings clear --old ${PIN}`);
  fingerprint = false; // system kasuje odciski razem z blokadą
  launch();
  let page = await app();
  await expect(page.locator("#vault-title")).toHaveText("Odzyskaj dostęp", { timeout: 30_000 });
  await page.getByLabel("Klucz odzyskiwania").fill(recoveryKey);
  await page.getByRole("button", { name: "Odblokuj", exact: true }).click();
  await opened(page);
  await go(page, "transactions");
  await page.locator("*:visible", { hasText: /^Zakupy sprzed aktualizacji$/ }).first().waitFor();
});

await step("Nowa blokada ekranu: klucz odzyskiwania zapisuje nowy klucz w sejfie", async () => {
  stop();
  adb("locksettings set-pin 5678");
  launch();
  let page = await app();
  const seen = await until("ekran skarbca", async () => { if (promptOpen()) { await sleep(500); await confirmWithPin("5678"); } const t = await title(page); return /Odzyskaj|Odblokuj/.test(t) ? t : null; });
  if (/Odblokuj/.test(seen)) await page.getByRole("button", { name: "Użyj klucza odzyskiwania" }).click();
  await page.getByLabel("Klucz odzyskiwania").fill(recoveryKey);
  await page.getByRole("button", { name: "Odblokuj", exact: true }).click();
  await confirmWithPin("5678");
  await opened(page);
  stop();
  launch();
  await confirmWithPin("5678");
  page = await app();
  await opened(page);
  await go(page, "transactions");
  await page.locator("*:visible", { hasText: /^Wydatek ze skrótu$/ }).first().waitFor();
});

await step("Nowy telefon: kopia z folderu i klucz odzyskiwania przywracają dane", async () => {
  adb(`pm clear ${PKG}`);
  const file = adb("find /sdcard/Documents /sdcard/Download -name 'saldo-auto-*' | sort | tail -1").trim();
  if (!file) throw new Error("Brak pliku kopii z wcześniejszego kroku");
  adbRaw("pull", file, "/tmp/kopia.json");
  launch();
  const page = await app();
  await page.getByRole("button", { name: "Dalej" }).click();
  await confirmWithPin("5678");
  const key2 = (await page.getByTestId("recovery-key").innerText()).trim();
  await page.getByLabel(/Zapisałem klucz/).check();
  await page.getByLabel(/drugą grupę/).fill(key2.split("-")[1]);
  await page.getByRole("button", { name: "Zaszyfruj dane" }).click();
  await page.locator("#onboarding-backup-input").setInputFiles("/tmp/kopia.json");
  await sleep(2500);
  capture("przywracanie");
  const field = page.getByLabel(/klucz odzyskiwania/i).first();
  await field.fill(recoveryKey);
  await page.keyboard.press("Enter");
  await sleep(2500);
  capture("przywracanie-po-kluczu");
  console.log("  PRZYCISKI:", (await page.getByRole("button").allInnerTexts()).join(" / ").slice(0, 600));
  const ok = page.getByRole("button", { name: /Importuj|Przywróć|Wczytaj/ }).last();
  if (await ok.isVisible().catch(() => false)) await ok.click();
  if (await page.locator("#btn-tour-skip").isVisible({ timeout: 3000 }).catch(() => false)) await page.locator("#btn-tour-skip").click();
  await opened(page);
  await go(page, "transactions");
  await page.locator("*:visible", { hasText: /^Zakupy sprzed aktualizacji$/ }).first().waitFor();
});

const log = adbRaw("logcat", "-d");
writeFileSync(`${outDir}/logcat.txt`, log);
const crashes = log.split("\n").filter((l) => /FATAL EXCEPTION|ANR in com\.saldo|Capacitor\/Console: .*(Error|Uncaught)/.test(l) || (/ E Capacitor/.test(l)));
console.log(`\nAwarie i błędy w logu (${crashes.length}):\n${crashes.slice(0, 40).join("\n")}`);
// Czemu system pokazał „nie odpowiada”: czyj to proces i co wtedy zajmowało procesor.
const anr = log.split("\n").filter((l) => /ActivityManager: (ANR in|Reason:|Load:|\s+[\d.]+% \d+\/)|WindowManager: ANR|InputDispatcher: .*(not respond|unresponsive|is not responding)/i.test(l));
console.log(`\nBrak odpowiedzi aplikacji (${anr.filter((l) => l.includes("ANR in")).length}):\n${anr.slice(0, 60).join("\n")}`);
const killed = log.split("\n").filter((l) => /Killing \d+:com\.saldo\.app/.test(l) && !/stop com\.saldo|clear data|force stop|installPackage/i.test(l));
console.log(`\nZamknięcia przez system (${killed.length}):\n${killed.join("\n")}`);
console.log("\n=== WYNIK ===");
for (const [s, n, note] of results) console.log(`${s}\t${n}\t${note}`);
console.log(`odcisk w emulatorze: ${fingerprint}`);
await device.close();
process.exit(results.some(([s]) => s !== "OK") ? 1 : 0);
