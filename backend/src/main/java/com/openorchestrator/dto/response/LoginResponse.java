package com.openorchestrator.dto.response;

/**
 * Jawaban masuk. Dibaca Studio, Open Assistant, dan dasbor — nama medannya bagian
 * dari kontrak API.
 */
public record LoginResponse(
        String token,
        long expiresInMinutes,
        String userId,
        String username,
        String displayName,
        String role,
        String tenantId,
        String tenantName) {
}
