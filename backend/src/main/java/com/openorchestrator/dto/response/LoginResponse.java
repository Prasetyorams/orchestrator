package com.openorchestrator.dto.response;

/**
 * Jawaban masuk. Dibaca Studio, Open Assistant, dan dasbor — nama medannya bagian
 * dari kontrak API.
 *
 * @param mustChangePassword V34: dasbor harus meminta sandi baru sebelum apa pun
 *                           (hanya dasbor yang pernah menerima true; klien lain ditolak)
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
        boolean mustChangePassword) {
}
