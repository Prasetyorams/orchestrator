package com.openorchestrator.model;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Nama peran yang punya arti khusus bagi kode.
 *
 * <p>Pengguna menyimpan NAMA perannya (kolom users.roles, dan users.role untuk
 * peran utamanya), jadi nama inilah yang dicocokkan — di kueri maupun di layanan.
 */
public final class RoleNames {

    /**
     * Peran yang selalu berarti semuanya, apa pun isi barisnya — dan barisnya
     * tidak bisa diubah atau dihapus. Tanpa itu, satu penyuntingan yang keliru
     * bisa mengunci semua orang di luar OpenOrchestrator, tanpa ada yang tersisa untuk
     * membukanya lagi.
     */
    public static final String ADMINISTRATOR = "Administrator";

    /** Peran pengguna baru yang disimpan tanpa menyebut perannya. */
    public static final String AUTOMATION_USER = "Automation User";

    private RoleNames() {
    }

    /**
     * Urutan simpan peran seseorang (V35): tanpa duplikat, Administrator di depan
     * kalau dipegang, sisanya sesuai urutan yang diminta. Yang pertama menjadi
     * peran utama (users.role) — yang dibaca Studio, Open Assistant, dan robot v1
     * sebagai "peran"-nya; Administrator di depan supaya pemeriksaan lama
     * "peran == Administrator" di sisi mereka tetap benar.
     */
    public static List<String> ordered(Collection<String> roles) {
        Set<String> unique = new LinkedHashSet<>(roles);
        List<String> ordered = new ArrayList<>(unique.size());

        if (unique.remove(ADMINISTRATOR)) ordered.add(ADMINISTRATOR);
        ordered.addAll(unique);

        return List.copyOf(ordered);
    }

    /**
     * Daftar peran dari nilai kolom users.roles seperti yang dikembalikan
     * {@code Database} (larik), atau dari users.role saja kalau larik itu tidak
     * ada (tiruan di uji, atau kueri yang tidak memilih kolom itu).
     */
    public static List<String> listOf(Object roles, Object fallbackRole) {
        if (roles instanceof Object[] array) {
            return Arrays.stream(array).filter(String.class::isInstance).map(String.class::cast).toList();
        }
        if (roles instanceof Collection<?> collection) {
            return collection.stream().filter(String.class::isInstance).map(String.class::cast).toList();
        }
        return fallbackRole instanceof String role ? List.of(role) : List.of();
    }
}
