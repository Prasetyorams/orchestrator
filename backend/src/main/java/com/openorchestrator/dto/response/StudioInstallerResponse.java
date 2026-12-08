package com.openorchestrator.dto.response;

/**
 * Tautan unduh installer Open Studio (V37).
 *
 * @param url       null kalau belum diisi atau sudah dihapus
 * @param updatedAt null kalau belum pernah diubah
 */
public record StudioInstallerResponse(String url, String updatedAt, String updatedBy) {
}
