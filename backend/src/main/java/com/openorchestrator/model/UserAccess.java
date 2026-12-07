package com.openorchestrator.model;

/**
 * Peran seseorang SAAT INI, apakah akunnya aktif, dan pola izin perannya.
 *
 * @param permissions        pola izin dipisah koma, persis seperti kolom roles.permissions;
 *                           null kalau baris perannya tidak ada
 * @param mustChangePassword wajib ganti sandi sebelum memakai apa pun selain profil dan ganti sandi (V34)
 */
public record UserAccess(String role, boolean active, String permissions, boolean mustChangePassword) {

    public UserAccess(String role, boolean active, String permissions) {
        this(role, active, permissions, false);
    }
}
