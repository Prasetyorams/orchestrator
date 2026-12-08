package com.openorchestrator.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/** Tautan unduh installer Open Studio per penyewa (V37), satu baris per penyewa. */
@Repository
@RequiredArgsConstructor
public class StudioInstallerRepository {

    private final Database database;

    /** @param url null kalau tautannya sudah dihapus */
    public record LinkRow(String url, Instant updatedAt, String updatedBy) {
    }

    public Optional<LinkRow> find(UUID tenantId) {
        List<LinkRow> rows = database.query("""
                SELECT url, updated_at, updated_by FROM studio_installer_settings WHERE tenant_id = ?
                """, StudioInstallerRepository::row, tenantId);
        return rows.stream().findFirst();
    }

    /** @param url null untuk menghapus tautannya */
    public void save(UUID tenantId, String url, String updatedBy) {
        database.update("""
                INSERT INTO studio_installer_settings (tenant_id, url, updated_at, updated_by)
                VALUES (?, ?, now(), ?)
                ON CONFLICT (tenant_id) DO UPDATE
                   SET url = EXCLUDED.url,
                       updated_at = EXCLUDED.updated_at,
                       updated_by = EXCLUDED.updated_by
                """, tenantId, url, updatedBy);
    }

    private static LinkRow row(ResultSet rs, int rowNumber) throws SQLException {
        OffsetDateTime updatedAt = rs.getObject("updated_at", OffsetDateTime.class);
        return new LinkRow(rs.getString("url"), updatedAt == null ? null : updatedAt.toInstant(),
                rs.getString("updated_by"));
    }
}
