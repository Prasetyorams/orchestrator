package com.openorchestrator.dto.response;

import java.util.List;

/**
 * Jawaban masuk. Dibaca Studio, Open Assistant, dan dasbor — nama medannya bagian
 * dari kontrak API.
 *
 * @param role               peran UTAMA (Administrator kalau dipegang) — medan lama, tetap satu nama
 * @param mustChangePassword V34: dasbor harus meminta sandi baru sebelum apa pun
 *                           (hanya dasbor yang pernah menerima true; klien lain ditolak)
 * @param roles              V35: semua peran pengguna itu, yang pertama sama dengan {@code role}
 */
public record LoginResponse(
        String token,
        long expiresInMinutes,
        String userId,
        String username,
        String displayName,
        String role,
        String tenantId,
        String tenantName,
        boolean mustChangePassword,
        List<String> roles) {
}
