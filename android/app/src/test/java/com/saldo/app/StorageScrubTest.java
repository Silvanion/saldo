package com.saldo.app;

import static org.junit.Assert.*;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;

import org.junit.Before;
import org.junit.Rule;
import org.junit.Test;
import org.junit.rules.TemporaryFolder;

public class StorageScrubTest {

    @Rule
    public TemporaryFolder data = new TemporaryFolder();

    private File files;
    private StorageScrub scrub;

    @Before
    public void setUp() throws IOException {
        files = data.newFolder("files");
        scrub = new StorageScrub(data.getRoot(), files);
    }

    private File touch(String path) throws IOException {
        File file = new File(data.getRoot(), path);
        file.getParentFile().mkdirs();
        new FileOutputStream(file).close();
        return file;
    }

    @Test
    public void removesOldStorageAndKeepsTransferUntilFinish() throws IOException {
        File db = touch("app_webview/Default/IndexedDB/https_localhost_0.indexeddb.leveldb/000003.log");
        File local = touch("app_webview/Default/Local Storage/leveldb/000003.log");
        File older = touch("app_webview/IndexedDB/https_localhost_0.indexeddb.leveldb/000003.log");
        File cookies = touch("app_webview/Default/Cookies");
        File secret = touch("shared_prefs/SaldoDeviceVault.xml");

        assertTrue(scrub.isNeeded());
        scrub.prepare("{\"zażółć\":1}");
        scrub.removeOldStorage();

        assertFalse(db.exists());
        assertFalse(local.exists());
        assertFalse(older.exists());
        assertTrue(cookies.exists());
        assertTrue(secret.exists());
        assertEquals("{\"zażółć\":1}", scrub.readRestoring());
        scrub.removeOldStorage(); // ponowny start przed wczytaniem danych
        assertEquals("{\"zażółć\":1}", scrub.readRestoring());

        scrub.finish();
        assertNull(scrub.readRestoring());
        assertFalse(scrub.isNeeded());
    }

    @Test
    public void withoutPreparedTransferNothingIsRemoved() throws IOException {
        File db = touch("app_webview/Default/IndexedDB/x/000003.log");
        scrub.removeOldStorage();
        assertTrue(db.exists());
        assertNull(scrub.readRestoring());
    }

    @Test
    public void failedPrepareLeavesNoTransfer() throws IOException {
        File db = touch("app_webview/Default/IndexedDB/x/000003.log");
        assertTrue(files.delete()); // brak katalogu = zapis niemożliwy
        assertThrows(IOException.class, () -> scrub.prepare("{}"));
        scrub.removeOldStorage();
        assertTrue(db.exists());
    }

    @Test
    public void rejectsNullOrNonJsonTransfer() throws IOException {
        File db = touch("app_webview/Default/IndexedDB/x/000003.log");
        assertThrows(IOException.class, () -> scrub.prepare(null));
        assertThrows(IOException.class, () -> scrub.prepare(""));
        assertThrows(IOException.class, () -> scrub.prepare("plain"));
        assertNull(scrub.readRestoring());
        scrub.removeOldStorage();
        assertTrue(db.exists());
    }
}
