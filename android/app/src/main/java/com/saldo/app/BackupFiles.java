package com.saldo.app;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Nazwy i rotacja automatycznych kopii w folderze wybranym przez użytkownika. Bez zależności od Androida, żeby dało się to testować. */
final class BackupFiles {

    static final int KEEP_DAYS = 7;
    // Kopia tyle razy mniejsza od starszej wygląda na reset danych albo świeżą instalację.
    static final int SHRINK_FACTOR = 5;
    private static final Pattern NAME = Pattern.compile("saldo-auto-(\\d{4}-\\d{2}-\\d{2})-\\d{9}\\.json");

    static final class Entry {
        final String id;
        final String name;
        final long size;

        Entry(String id, String name, long size) {
            this.id = id;
            this.name = name;
            this.size = size;
        }

        String day() {
            return dayOf(name);
        }
    }

    private BackupFiles() {}

    /** Każdy zapis ma własną nazwę: starsza kopia znika dopiero, gdy nowa jest zapisana i sprawdzona. */
    static String newName(Date now) {
        return "saldo-auto-" + new SimpleDateFormat("yyyy-MM-dd-HHmmssSSS", Locale.ROOT).format(now) + ".json";
    }

    /** Data z nazwy albo null, gdy to nie jest kopia Saldo. */
    static String dayOf(String name) {
        Matcher m = NAME.matcher(name == null ? "" : name);
        return m.matches() ? m.group(1) : null;
    }

    static String folderName(String phoneModel) {
        String model = phoneModel == null ? "" : phoneModel.replaceAll("[^\\p{L}\\p{N}_-]+", "-").replaceAll("^-+|-+$", "");
        return "Saldo kopie " + (model.isEmpty() ? "telefon" : model);
    }

    static List<Entry> newestFirst(List<Entry> files) {
        List<Entry> backups = new ArrayList<>();
        for (Entry file : files) if (file.day() != null) backups.add(file);
        Collections.sort(backups, Comparator.comparing((Entry e) -> e.name).reversed());
        return backups;
    }

    /**
     * Kopie do usunięcia po udanym zapisie `written`: wcześniejsze z tego samego dnia i starsze niż ostatnie 7 dni z kopią.
     * Dużo większa kopia zostaje, żeby pusta aplikacja nie wyparła dobrych danych.
     */
    static List<Entry> toDelete(List<Entry> files, Entry written) {
        List<Entry> result = new ArrayList<>();
        TreeSet<String> days = new TreeSet<>(Collections.reverseOrder());
        days.add(written.day());
        for (Entry backup : newestFirst(files)) {
            if (backup.name.equals(written.name)) continue;
            boolean sameDay = !days.add(backup.day());
            boolean tooOld = days.headSet(backup.day()).size() >= KEEP_DAYS;
            if ((sameDay || tooOld) && backup.size <= written.size * SHRINK_FACTOR) result.add(backup);
        }
        return result;
    }
}
