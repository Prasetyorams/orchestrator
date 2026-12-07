package com.openorchestrator.model;

import java.util.List;

/**
 * Peran seseorang SAAT INI, apakah akunnya aktif, dan pola izin perannya.
 *
 * @param roles              semua peran orang itu (V35); yang pertama peran utamanya
 * @param permissions        pola izin SEMUA perannya, dipisah koma seperti kolom roles.permissions;
 *                           null kalau tidak satu pun baris perannya ada
 * @param mustChangePassword wajib ganti sandi sebelum memakai apa pun selain profil dan ganti sandi (V34)
 */
public record UserAccess(List<String> roles, boolean active, String permissions, boolean mustChangePassword) {

    public UserAccess {
        roles = roles == null ? List.of() : List.copyOf(roles);
    }

    /** Satu peran saja — bentuk sebelum V35. */
    public UserAccess(String role, boolean active, String permissions) {
        this(role == null ? List.of() : List.of(role), active, permissions, false);
    }

    /** Administrator di antara perannya berarti semuanya, apa pun peran lainnya. */
    public boolean isAdministrator() {
        return roles.contains(RoleNames.ADMINISTRATOR);
    }
}
