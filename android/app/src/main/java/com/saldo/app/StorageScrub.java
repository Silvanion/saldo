package com.saldo.app;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/**
 * Usunięcie jawnych resztek z plików WebView po włączeniu szyfrowania. Odpowiednik electron/storageScrub.cjs,
 * tam jest opis kroków i powód restartu. Przerwanie w dowolnym miejscu nie gubi danych: do czasu
 * sprawdzonego wczytania leżą w PENDING albo RESTORING.
 */
final class StorageScrub {

    private static final String PENDING = "vault-transfer.json";
    private static final String RESTORING = "vault-transfer-restoring.json";
    private static final String DONE = "storage-scrub-v1";

    // Zależnie od wersji WebView profil leży w podkatalogu Default albo wprost w app_webview.
    private static final String[] PROFILES = { "app_webview/Default", "app_webview" };
    private static final String[] OLD_STORAGE = { "IndexedDB", "Local Storage", "Session Storage" };

    private final File dataDir;
    private final File filesDir;

    StorageScrub(File dataDir, File filesDir) {
        this.dataDir = dataDir;
        this.filesDir = filesDir;
    }

    boolean isNeeded() {
        return !file(DONE).exists();
    }

    /** Krok 1. Rzuca, gdy zapis się nie powiódł: wtedy nic nie wolno kasować. */
    void prepare(String json) throws IOException {
        if (json == null) throw new IOException("Brak danych do przeniesienia.");
        String trimmed = json.trim();
        if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) {
            throw new IOException("Nieprawidłowy format danych do przeniesienia.");
        }
        File tmp = file(PENDING + ".tmp");
        try (FileOutputStream out = new FileOutputStream(tmp)) {
            out.write(json.getBytes(StandardCharsets.UTF_8));
            out.getFD().sync();
        }
        if (!read(tmp).equals(json) || !tmp.renameTo(file(PENDING))) {
            throw new IOException("Zapis danych do przeniesienia nie powiódł się.");
        }
    }

    /** Krok 2. Tylko w nowym procesie, zanim powstanie WebView. */
    void removeOldStorage() {
        if (!file(PENDING).exists()) return;
        for (String profile : PROFILES) {
            for (String name : OLD_STORAGE) delete(new File(new File(dataDir, profile), name));
        }
        // Także po błędzie kasowania: część plików mogła już zniknąć, więc dane trzeba wczytać z powrotem.
        file(PENDING).renameTo(file(RESTORING));
    }

    /** Krok 3: dane do wczytania albo null. PENDING zostaje tu tylko wtedy, gdy krok 2 się nie powiódł. */
    String readRestoring() throws IOException {
        if (file(RESTORING).exists()) return read(file(RESTORING));
        return file(PENDING).exists() ? read(file(PENDING)) : null;
    }

    /** Koniec: dane są już w nowych plikach albo nie było czego czyścić. */
    void finish() throws IOException {
        delete(file(RESTORING));
        delete(file(PENDING));
        if (file(RESTORING).exists() || file(PENDING).exists()) throw new IOException("Nie udało się usunąć danych odłożonych.");
        new FileOutputStream(file(DONE)).close();
    }

    private File file(String name) {
        return new File(filesDir, name);
    }

    private static void delete(File file) {
        File[] children = file.listFiles();
        if (children != null) {
            for (File child : children) delete(child);
        }
        file.delete();
    }

    private static String read(File file) throws IOException {
        try (InputStream in = new FileInputStream(file)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) out.write(buffer, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }
}
