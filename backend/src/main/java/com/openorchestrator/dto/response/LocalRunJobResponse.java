package com.openorchestrator.dto.response;

/**
 * Job untuk satu jalan lokal Open Assistant (V39).
 *
 * @param created false kalau {@code localRunId} yang sama sudah pernah didaftarkan — job lamanya yang dijawab
 */
public record LocalRunJobResponse(String id, String state, String processName, String folderId, String source,
                                  boolean created) {
}
