package id.jakforge.openorchestrator.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/** Pemasang Robot Agent per versi, versi sasaran, dan laporan pembaruan per mesin (V26). */
@Repository
@RequiredArgsConstructor
public class AgentUpdateRepository {

    /** Patokan per mesin yang berarti "jangan perbarui mesin ini". */
    public static final String MACHINE_NONE = "none";

    /** Satu versi pemasang di folder pembaruan. */
    public record Update(UUID id, String version, String fileName, long sizeBytes, String sha256,
                         String releaseNotes) {
    }

    /** Sasaran untuk satu mesin, sebelum diselesaikan (mesin menimpa penyewa). */
    public record Target(String machineVersion, boolean machineForce, String tenantVersion, boolean tenantForce,
                         String agentVersion) {
    }

    private final Database database;

    public List<Map<String, Object>> findAll(UUID tenantId) {
        return database.queryRows("""
                SELECT version, file_name, size_bytes, sha256, release_notes, uploaded_by, uploaded_at
                  FROM agent_updates WHERE tenant_id = ?
                """, tenantId);
    }

    public Optional<Update> find(UUID tenantId, String version) {
        return database.query("""
                SELECT id, version, file_name, size_bytes, sha256, release_notes
                  FROM agent_updates WHERE tenant_id = ? AND version = ?
                """, (rs, rowNumber) -> new Update(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                        rs.getLong(4), rs.getString(5), rs.getString(6)), tenantId, version).stream().findFirst();
    }

    public void insert(UUID id, UUID tenantId, String version, String fileName, long sizeBytes, String sha256,
                       String releaseNotes, String uploadedBy) {
        database.update("""
                INSERT INTO agent_updates (id, tenant_id, version, file_name, size_bytes, sha256, release_notes,
                                           uploaded_by, uploaded_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, now())
                """, id, tenantId, version, fileName, sizeBytes, sha256, releaseNotes, uploadedBy);
    }

    public int delete(UUID tenantId, String version) {
        return database.update("DELETE FROM agent_updates WHERE tenant_id = ? AND version = ?", tenantId, version);
    }

    /** Versi itu masih jadi sasaran penyewa atau dipatok di sebuah mesin. */
    public boolean isTargeted(UUID tenantId, String version) {
        return database.exists("""
                SELECT (SELECT count(*) FROM tenants WHERE id = ? AND agent_update_version = ?)
                     + (SELECT count(*) FROM machines WHERE tenant_id = ? AND agent_update_version = ?)
                """, tenantId, version, tenantId, version);
    }

    public Map<String, Object> findTenantTarget(UUID tenantId) {
        return database.queryRow("""
                SELECT agent_update_version AS version, agent_update_force AS force FROM tenants WHERE id = ?
                """, tenantId).orElse(Map.of());
    }

    public void setTenantTarget(UUID tenantId, String version, boolean force) {
        database.update("UPDATE tenants SET agent_update_version = ?, agent_update_force = ? WHERE id = ?",
                version, force, tenantId);
    }

    /** @return 0 kalau mesinnya tidak ada */
    public int setMachineTarget(UUID tenantId, String machineName, String version, boolean force) {
        return database.update("""
                UPDATE machines SET agent_update_version = ?, agent_update_force = ?
                 WHERE tenant_id = ? AND name = ?
                """, version, force, tenantId, machineName);
    }

    public Optional<Target> findTarget(UUID machineId) {
        return database.query("""
                SELECT m.agent_update_version, m.agent_update_force, t.agent_update_version, t.agent_update_force,
                       m.agent_version
                  FROM machines m JOIN tenants t ON t.id = m.tenant_id
                 WHERE m.id = ?
                """, (rs, rowNumber) -> new Target(rs.getString(1), rs.getBoolean(2), rs.getString(3),
                        rs.getBoolean(4), rs.getString(5)), machineId).stream().findFirst();
    }

    /** Mesin penyewa dengan versi agent, patokannya, dan laporan pembaruan terakhir. */
    public List<Map<String, Object>> findMachines(UUID tenantId) {
        return database.queryRows("""
                SELECT name, agent_version, last_agent_heartbeat_at, agent_update_version AS pinned_version,
                       agent_update_force AS pinned_force, agent_update_id, agent_update_state, agent_update_from,
                       agent_update_target, agent_update_error, agent_update_message, agent_update_reported_at
                  FROM machines
                 WHERE tenant_id = ?
                 ORDER BY lower(name)
                """, tenantId);
    }

    public void recordStatus(UUID machineId, String updateId, String state, String fromVersion, String targetVersion,
                             String errorCode, String message) {
        database.update("""
                UPDATE machines
                   SET agent_update_id = ?, agent_update_state = ?, agent_update_from = ?, agent_update_target = ?,
                       agent_update_error = ?, agent_update_message = ?, agent_update_reported_at = now()
                 WHERE id = ?
                """, updateId, state, fromVersion, targetVersion, errorCode, message, machineId);
    }
}
