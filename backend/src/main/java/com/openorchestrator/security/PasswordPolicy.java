package com.openorchestrator.security;

import com.openorchestrator.common.ApiException;

import java.util.Locale;

/**
 * Syarat kata sandi baru untuk akun lokal.
 *
 * <p>Berlaku setiap kali kata sandi DIBUAT: pengguna baru, sandi yang direset
 * pengelola, akun Windows AD yang dikembalikan ke akun lokal, dan ganti sandi
 * sendiri. Kata sandi lama yang belum memenuhi syarat tetap bisa dipakai masuk:
 * menolaknya saat masuk berarti mengunci orang dari akunnya sendiri.
 *
 * <p>Tidak berlaku untuk sandi Windows robot dan sandi aset Credential. Keduanya
 * salinan sandi sistem lain, dan aturannya milik sistem itu.
 *
 * <p>Syaratnya:
 * <ul>
 *   <li>minimal {@value #MIN_LENGTH} karakter;</li>
 *   <li>memuat huruf besar, huruf kecil, angka, dan simbol. Spasi boleh dipakai,
 *       tapi tidak dihitung sebagai simbol;</li>
 *   <li>tidak memuat nama penggunanya (huruf besar atau kecil tidak dibedakan),
 *       seperti aturan kerumitan sandi Windows. Nama yang lebih pendek dari tiga
 *       karakter tidak diperiksa: hampir semua sandi akan memuatnya.</li>
 * </ul>
 *
 * <p>Dasbor memeriksa syarat yang sama sambil orang mengetik
 * ({@code frontend/lib/passwordPolicy.ts}). Pemeriksaan DI SINI-lah yang menentukan;
 * siapa pun bisa memanggil API-nya langsung.
 */
public final class PasswordPolicy {

    public static final int MIN_LENGTH = 8;

    /** Nama pengguna sependek ini tidak diperiksa di dalam sandi. */
    static final int MIN_CHECKED_USERNAME_LENGTH = 3;

    public static final String REQUIREMENTS =
            "Kata sandi minimal 8 karakter dan harus memuat huruf besar, huruf kecil, angka, dan simbol.";
    public static final String CONTAINS_USERNAME = "Kata sandi tidak boleh memuat nama pengguna.";

    /** errorCode untuk klien yang bercabang tanpa membaca pesannya. */
    public static final String ERROR_CODE = "PASSWORD_TOO_WEAK";

    private PasswordPolicy() {
    }

    /**
     * Masalah pertama kata sandi ini, atau null kalau memenuhi syarat.
     *
     * @param username pemilik sandinya; null = tidak diperiksa
     */
    public static String problemOf(String password, String username) {
        if (password == null || !isComplex(password)) {
            return REQUIREMENTS;
        }
        if (username != null && username.strip().length() >= MIN_CHECKED_USERNAME_LENGTH
                && lower(password).contains(lower(username.strip()))) {
            return CONTAINS_USERNAME;
        }
        return null;
    }

    /** Tolak dengan 400 kalau sandinya belum memenuhi syarat. */
    public static void require(String password, String username) {
        String problem = problemOf(password, username);
        if (problem != null) {
            throw ApiException.badRequest(problem).withCode(ERROR_CODE);
        }
    }

    private static boolean isComplex(String password) {
        // Dihitung per code point, bukan per char: satu emoji atau aksara di luar
        // BMP adalah satu karakter, bukan dua.
        if (password.codePointCount(0, password.length()) < MIN_LENGTH) return false;

        boolean upper = false, lower = false, digit = false, symbol = false;
        for (int cp : password.codePoints().toArray()) {
            if (Character.isUpperCase(cp)) upper = true;
            else if (Character.isLowerCase(cp)) lower = true;
            else if (Character.isDigit(cp)) digit = true;
            else if (!Character.isLetter(cp) && !Character.isWhitespace(cp) && !Character.isISOControl(cp)) symbol = true;
        }
        return upper && lower && digit && symbol;
    }

    private static String lower(String s) {
        return s.toLowerCase(Locale.ROOT);
    }
}
