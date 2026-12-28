package com.saldo.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.List;

public class BackupFilesTest {

    private static BackupFiles.Entry backup(String day, String time, long size) {
        String name = "saldo-auto-" + day + "-" + time + ".json";
        return new BackupFiles.Entry(name, name, size);
    }

    private static List<String> deleted(List<BackupFiles.Entry> files, BackupFiles.Entry written) {
        List<String> names = new ArrayList<>();
        for (BackupFiles.Entry e : BackupFiles.toDelete(files, written)) names.add(e.name);
        return names;
    }

    @Test
    public void newNameIsRecognisedAndForeignFilesAreNot() {
        assertTrue(BackupFiles.dayOf(BackupFiles.newName(new Date())).matches("\\d{4}-\\d{2}-\\d{2}"));
        assertNull(BackupFiles.dayOf("wakacje.json"));
        assertNull(BackupFiles.dayOf("saldo-auto-2026-12-28.json"));
        assertNull(BackupFiles.dayOf(null));
    }

    @Test
    public void replacesEarlierBackupFromTheSameDayOnly() {
        BackupFiles.Entry morning = backup("2026-12-28", "080000000", 100);
        BackupFiles.Entry yesterday = backup("2026-12-27", "200000000", 100);
        BackupFiles.Entry written = backup("2026-12-28", "210000000", 110);
        BackupFiles.Entry foreign = new BackupFiles.Entry("x", "notatki.txt", 5);
        assertEquals(Collections.singletonList(morning.name), deleted(Arrays.asList(morning, yesterday, written, foreign), written));
    }

    @Test
    public void keepsSevenDays() {
        List<BackupFiles.Entry> files = new ArrayList<>();
        for (int day = 20; day <= 28; day++) files.add(backup("2026-12-" + day, "120000000", 100));
        BackupFiles.Entry written = files.get(files.size() - 1);
        assertEquals(Arrays.asList("saldo-auto-2026-12-21-120000000.json", "saldo-auto-2026-12-20-120000000.json"), deleted(files, written));
    }

    @Test
    public void keepsMuchLargerBackupAfterReset() {
        BackupFiles.Entry full = backup("2026-12-28", "080000000", 60_000);
        BackupFiles.Entry written = backup("2026-12-28", "210000000", 900);
        assertTrue(deleted(Arrays.asList(full, written), written).isEmpty());
    }

    @Test
    public void folderNameIsSafe() {
        assertEquals("Saldo kopie Redmi-Note-8", BackupFiles.folderName("Redmi Note 8"));
        assertEquals("Saldo kopie telefon", BackupFiles.folderName(" / "));
    }
}
