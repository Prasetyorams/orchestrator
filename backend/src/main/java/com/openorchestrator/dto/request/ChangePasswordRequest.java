package com.openorchestrator.dto.request;

import com.openorchestrator.common.Strings;
import com.openorchestrator.security.PasswordPolicy;
import jakarta.validation.constraints.NotNull;

/**
 * Ganti kata sandi sendiri (POST /api/auth/password).
 *
 * <p>Kata sandi TIDAK dipangkas: spasi di awal atau akhir adalah bagian dari
 * kata sandinya.
 *
 * <p>Syarat sandi barunya ({@link PasswordPolicy}) diperiksa layanan, karena
 * salah satunya bergantung pada nama pengguna yang memintanya.
 */
public record ChangePasswordRequest(
        @NotNull(message = "Kata sandi saat ini wajib diisi.")
        String currentPassword,

        @NotNull(message = PasswordPolicy.REQUIREMENTS)
        String newPassword) {

    public ChangePasswordRequest {
        currentPassword = Strings.emptyToNull(currentPassword);
        newPassword = Strings.emptyToNull(newPassword);
    }
}
