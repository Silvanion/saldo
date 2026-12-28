package com.saldo.app;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;

import androidx.activity.result.ActivityResult;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;

/**
 * Automatyczne kopie w folderze wybranym w systemowym oknie (Storage Access Framework). Saldo dostaje dostęp tylko
 * do tego folderu, bez uprawnienia do całej pamięci, a kopie zostają po odinstalowaniu aplikacji.
 * Wywoływane z src/services/phoneBackup.ts, które przepuszcza wyłącznie zaszyfrowane dane.
 */
@CapacitorPlugin(name = "BackupFolder")
public class BackupFolderPlugin extends Plugin {

    private static final String TREE = "tree";
    private static final String LAST_DAY = "lastDay";
    private static final String LOCAL_STORAGE = "com.android.externalstorage.documents";
    private static final int ACCESS = Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_WRITE_URI_PERMISSION;
    private static final String UNAVAILABLE = "Folder jest niedostępny. Wybierz go ponownie albo włóż kartę pamięci.";

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(currentStatus());
    }

    @PluginMethod
    public void choose(PluginCall call) {
        try {
            startActivityForResult(call, new Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).addFlags(ACCESS | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION), "folderChosen");
        } catch (ActivityNotFoundException e) {
            call.reject("Ten telefon nie ma okna wyboru folderu.", e);
        }
    }

    @ActivityCallback
    private void folderChosen(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri tree = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() != Activity.RESULT_OK || tree == null) {
            call.resolve(currentStatus());
            return;
        }
        try {
            resolver().takePersistableUriPermission(tree, ACCESS);
            backupDir(tree);
        } catch (IOException | RuntimeException e) {
            call.reject("Saldo nie może zapisywać w tym folderze. Wybierz inny.", e);
            return;
        }
        Uri previous = tree();
        if (previous != null && !previous.equals(tree)) release(previous);
        prefs().edit().putString(TREE, tree.toString()).remove(LAST_DAY).apply();
        call.resolve(currentStatus());
    }

    /** Przestaje zapisywać kopie. Pliki, które już są w folderze, zostają. */
    @PluginMethod
    public void clear(PluginCall call) {
        Uri tree = tree();
        if (tree != null) release(tree);
        prefs().edit().clear().apply();
        call.resolve();
    }

    @PluginMethod
    public void write(PluginCall call) {
        String json = call.getString("json");
        Uri tree = tree();
        if (json == null || tree == null) {
            call.reject("Nie wybrano folderu na kopie.");
            return;
        }
        try {
            Uri dir = backupDir(tree);
            BackupFiles.Entry written = writeVerified(dir, json.getBytes(StandardCharsets.UTF_8));
            prefs().edit().putString(LAST_DAY, written.day()).apply();
            for (BackupFiles.Entry old : BackupFiles.toDelete(list(dir), written)) {
                deleteQuietly(DocumentsContract.buildDocumentUriUsingTree(tree, old.id));
            }
            call.resolve();
        } catch (IOException | RuntimeException e) {
            call.reject(e instanceof BackupException ? e.getMessage() : UNAVAILABLE, e);
        }
    }

    @PluginMethod
    public void read(PluginCall call) {
        String name = call.getString("name");
        try {
            Uri dir = backupDir(requireTree());
            for (BackupFiles.Entry backup : BackupFiles.newestFirst(list(dir))) {
                if (!backup.name.equals(name)) continue;
                JSObject result = new JSObject();
                result.put("json", new String(readAll(DocumentsContract.buildDocumentUriUsingTree(dir, backup.id)), StandardCharsets.UTF_8));
                call.resolve(result);
                return;
            }
            call.reject("Tej kopii już nie ma w folderze.");
        } catch (IOException | RuntimeException e) {
            call.reject(UNAVAILABLE, e);
        }
    }

    private static final class BackupException extends IOException {
        BackupException(String message) {
            super(message);
        }
    }

    private BackupFiles.Entry writeVerified(Uri dir, byte[] data) throws IOException {
        String name = BackupFiles.newName(new Date());
        // Typ ogólny: przy innym część telefonów dopisuje do nazwy własne rozszerzenie.
        Uri file = DocumentsContract.createDocument(resolver(), dir, "application/octet-stream", name);
        if (file == null) throw new BackupException("Nie udało się utworzyć pliku kopii.");
        try {
            try (OutputStream out = resolver().openOutputStream(file, "w")) {
                if (out == null) throw new IOException("Brak strumienia zapisu");
                out.write(data);
            }
            if (!Arrays.equals(data, readAll(file))) throw new IOException("Plik różni się od danych");
        } catch (IOException | RuntimeException e) {
            deleteQuietly(file);
            throw new BackupException("Kopia nie zapisała się w całości. Sprawdź, czy jest wolne miejsce.");
        }
        return new BackupFiles.Entry(DocumentsContract.getDocumentId(file), name, data.length);
    }

    private JSObject currentStatus() {
        JSObject status = new JSObject();
        Uri tree = tree();
        if (tree == null) return status;
        status.put("folder", folderLabel(tree));
        // Aplikacja chmury albo serwera plików trzyma kopię poza telefonem; pamięć i karta giną razem z nim.
        status.put("outsidePhone", !LOCAL_STORAGE.equals(tree.getAuthority()) && !"com.android.providers.downloads.documents".equals(tree.getAuthority()));
        status.put("lastDate", prefs().getString(LAST_DAY, null));
        JSArray backups = new JSArray();
        try {
            for (BackupFiles.Entry backup : BackupFiles.newestFirst(list(backupDir(tree)))) {
                JSObject item = new JSObject();
                item.put("name", backup.name);
                item.put("date", backup.day());
                item.put("size", backup.size);
                backups.put(item);
            }
        } catch (IOException | RuntimeException e) {
            status.put("error", UNAVAILABLE);
        }
        status.put("backups", backups);
        return status;
    }

    /** Pamięć telefonu ma identyfikatory „primary:Folder/Podfolder”; u innych dostawców zostaje nazwa folderu. */
    private String folderLabel(Uri tree) {
        String id = DocumentsContract.getTreeDocumentId(tree);
        if (LOCAL_STORAGE.equals(tree.getAuthority())) {
            String[] parts = id.split(":", 2);
            return ("primary".equals(parts[0]) ? "Pamięć telefonu" : "Karta pamięci") + (parts.length > 1 && !parts[1].isEmpty() ? "/" + parts[1] : "");
        }
        try {
            return displayName(DocumentsContract.buildDocumentUriUsingTree(tree, id));
        } catch (IOException | RuntimeException e) {
            return "Wybrany folder";
        }
    }

    /** Własny podfolder telefonu, żeby dwa urządzenia nie kasowały sobie kopii. */
    private Uri backupDir(Uri tree) throws IOException {
        Uri root = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree));
        String wanted = BackupFiles.folderName(Build.MODEL);
        if (wanted.equals(displayName(root))) return root;
        try (Cursor c = children(root)) {
            while (c.moveToNext()) {
                if (wanted.equals(c.getString(1)) && Document.MIME_TYPE_DIR.equals(c.getString(3))) {
                    return DocumentsContract.buildDocumentUriUsingTree(tree, c.getString(0));
                }
            }
        }
        Uri created = DocumentsContract.createDocument(resolver(), root, Document.MIME_TYPE_DIR, wanted);
        if (created == null) throw new IOException("Nie udało się utworzyć folderu kopii");
        return created;
    }

    private String displayName(Uri document) throws IOException {
        try (Cursor c = resolver().query(document, new String[] { Document.COLUMN_DISPLAY_NAME }, null, null, null)) {
            if (c == null || !c.moveToFirst()) throw new IOException("Folder nie istnieje");
            return c.getString(0);
        }
    }

    private Cursor children(Uri dir) throws IOException {
        Uri uri = DocumentsContract.buildChildDocumentsUriUsingTree(dir, DocumentsContract.getDocumentId(dir));
        Cursor cursor = resolver().query(uri, new String[] { Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_SIZE, Document.COLUMN_MIME_TYPE }, null, null, null);
        if (cursor == null) throw new IOException("Folder nie odpowiada");
        return cursor;
    }

    private List<BackupFiles.Entry> list(Uri dir) throws IOException {
        List<BackupFiles.Entry> files = new ArrayList<>();
        try (Cursor c = children(dir)) {
            while (c.moveToNext()) files.add(new BackupFiles.Entry(c.getString(0), c.getString(1), c.getLong(2)));
        }
        return files;
    }

    private byte[] readAll(Uri file) throws IOException {
        try (InputStream in = resolver().openInputStream(file)) {
            if (in == null) throw new IOException("Brak strumienia odczytu");
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buffer = new byte[64 * 1024];
            for (int n = in.read(buffer); n >= 0; n = in.read(buffer)) out.write(buffer, 0, n);
            return out.toByteArray();
        }
    }

    /** Nieudane sprzątanie nie unieważnia zapisanej kopii; plik zniknie przy następnym zapisie. */
    private void deleteQuietly(Uri file) {
        try {
            DocumentsContract.deleteDocument(resolver(), file);
        } catch (IOException | RuntimeException ignored) {
        }
    }

    private void release(Uri tree) {
        try {
            resolver().releasePersistableUriPermission(tree, ACCESS);
        } catch (SecurityException ignored) {
            // Użytkownik mógł już cofnąć dostęp w ustawieniach systemu.
        }
    }

    private Uri requireTree() throws IOException {
        Uri tree = tree();
        if (tree == null) throw new IOException("Nie wybrano folderu");
        return tree;
    }

    private Uri tree() {
        String saved = prefs().getString(TREE, null);
        return saved == null ? null : Uri.parse(saved);
    }

    private ContentResolver resolver() {
        return getContext().getContentResolver();
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences("backup-folder", Context.MODE_PRIVATE);
    }
}
