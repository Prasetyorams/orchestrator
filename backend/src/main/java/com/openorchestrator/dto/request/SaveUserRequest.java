package com.openorchestrator.dto.request;

import com.fasterxml.jackson.annotation.JsonProperty;
import com.openorchestrator.common.Strings;
import jakarta.validation.constraints.NotNull;

import java.util.List;
import java.util.Objects;

/**
 * Membuat atau memperbarui pengguna (POST /api/users).
 *
 * <p>Aturan kata sandinya — wajib untuk pengguna baru, boleh kosong saat
 * menyunting — bergantung pada apakah penggunanya sudah ada, jadi diperiksa
 * layanan.
 *
 * @param password kosong saat menyunting berarti kata sandinya tidak diganti
 * @param role     satu peran — bentuk sebelum V35; diabaikan kalau {@code roles} dikirim.
 *                 Kosong (dan tanpa roles) saat menyunting berarti perannya tidak diganti
 * @param isActive     tidak dikirim berarti aktif
 * @param authProvider LOCAL atau AD (V19); kosong = akun lokal untuk pengguna baru, tidak berubah saat menyunting
 * @param adUsername   nama Windows AD (sAMAccountName) untuk authProvider AD; kosong = sama dengan username
 * @param mustChangePassword V34, hanya akun lokal: wajib ganti sandi saat masuk berikutnya.
 *                           Tidak dikirim = tidak untuk pengguna baru, tidak berubah saat menyunting
 * @param roles    V35: SEMUA peran pengguna itu (menggantikan yang lama). Tidak dikirim = lihat {@code role};
 *                 daftar kosong ditolak — setiap pengguna memegang paling sedikit satu peran
 */
public record SaveUserRequest(
        @NotNull(message = "Nama pengguna wajib diisi.")
        String username,
        String password,
        String displayName,
        String email,
        String role,
        @JsonProperty("isActive") Boolean isActive,
        String authProvider,
        String adUsername,
        Boolean mustChangePassword,
        List<String> roles) {

    public SaveUserRequest(String username, String password, String displayName, String email, String role,
                           Boolean isActive) {
        this(username, password, displayName, email, role, isActive, null, null, null, null);
    }

    public SaveUserRequest {
        username = Strings.trimToNull(username);
        password = Strings.emptyToNull(password);
        displayName = Strings.emptyToNull(displayName);
        email = Strings.emptyToNull(email);
        role = Strings.emptyToNull(role);
        isActive = isActive == null || isActive;
        authProvider = Strings.trimToNull(authProvider);
        adUsername = Strings.trimToNull(adUsername);
        roles = roles == null ? null : roles.stream().map(Strings::trimToNull).filter(Objects::nonNull).toList();
    }

    /**
     * Peran yang diminta: {@code roles} kalau dikirim, kalau tidak {@code role} sebagai
     * satu-satunya peran. Null = tidak menyebut peran sama sekali.
     */
    public List<String> requestedRoles() {
        if (roles != null) return roles;
        return role == null ? null : List.of(role);
    }

    public SaveUserRequest withAdUsername(String value) {
        return new SaveUserRequest(username, password, displayName, email, role, isActive, authProvider, value,
                mustChangePassword, roles);
    }
}
