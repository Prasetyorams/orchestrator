package id.jakforge.openorchestrator.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Sumber selain proses dan job untuk API eksternal (V28): pemicu, antrean,
 * aset, mesin, robot, catatan, audit, dan kalender — selalu dibatasi folder
 * yang boleh dibuka aplikasi itu (dan prosesnya, untuk yang terkait proses).
 *
 * <p>Isi rahasia (nilai aset Credential/Secret) tidak pernah dibaca di sini.
 */
@Repository
@RequiredArgsConstructor
public class ExternalResourceRepository {

    private final Database database;

    private static String in(List<Object> args, Collection<UUID> ids) {
        args.addAll(ids);
        return "(" + Database.placeholders(ids.size()) + ")";
    }

    // ----------------------------------------------------------------- pemicu

    public List<Map<String, Object>> findTriggers(UUID tenantId, UUID appId, UUID triggerId) {
        List<Object> args = new ArrayList<>(List.of(tenantId));
        String allowed = ExternalAppRepository.processAllowed(args, appId);
        String one = "";
        if (triggerId != null) {
            one = " AND t.id = ?";
            args.add(triggerId);
        }

        return database.queryRows("""
                SELECT t.id, t.name, t.type, t.process_name, p.id AS process_id, t.folder_id, t.enabled, t.cron,
                       t.interval_minutes, t.timezone, t.next_run_at, t.last_run_at, t.queue_name
                  FROM triggers t
                  JOIN processes p ON p.tenant_id = t.tenant_id AND p.folder_id = t.folder_id AND p.name = t.process_name
                 WHERE t.tenant_id = ? AND %s%s
                 ORDER BY lower(t.name)
                """.formatted(allowed, one), args.toArray());
    }

    // ----------------------------------------------------------------- aset

    /** Aset di folder-folder itu; nilai hanya ikut untuk Text, Integer, dan Bool. */
    public List<Map<String, Object>> findAssets(UUID tenantId, Collection<UUID> folderIds, String name) {
        if (folderIds.isEmpty()) return List.of();
        List<Object> args = new ArrayList<>(List.of(tenantId));
        String folders = in(args, folderIds);
        String one = "";
        if (name != null) {
            one = " AND a.name = ?";
            args.add(name);
        }

        return database.queryRows("""
                SELECT a.name, a.type, a.description, a.scope, a.folder_id, a.updated_at,
                       CASE WHEN a.type IN ('Text', 'Integer', 'Bool') THEN a.value_text END AS value,
                       CASE WHEN a.type = 'Credential' THEN a.username END AS username
                  FROM assets a
                 WHERE a.tenant_id = ? AND a.folder_id IN %s%s
                 ORDER BY lower(a.name)
                """.formatted(folders, one), args.toArray());
    }

    // ----------------------------------------------------------------- mesin dan robot

    public List<Map<String, Object>> findMachines(UUID tenantId, Collection<UUID> folderIds) {
        if (folderIds.isEmpty()) return List.of();
        List<Object> args = new ArrayList<>(List.of(tenantId));
        String folders = in(args, folderIds);

        return database.queryRows("""
                SELECT m.id, m.name, m.state, m.agent_version, m.last_agent_heartbeat_at,
                       COALESCE(m.last_agent_heartbeat_at > now() - interval '60 seconds', FALSE) AS online
                  FROM machines m
                 WHERE m.tenant_id = ?
                   AND EXISTS (SELECT 1 FROM folder_machines fm WHERE fm.machine_id = m.id AND fm.folder_id IN %s)
                 ORDER BY lower(m.name)
                """.formatted(folders), args.toArray());
    }

    public List<Map<String, Object>> findRobots(UUID tenantId, Collection<UUID> folderIds) {
        if (folderIds.isEmpty()) return List.of();
        List<Object> args = new ArrayList<>(List.of(tenantId));
        String folders = in(args, folderIds);

        return database.queryRows("""
                SELECT r.id, r.name, r.type, m.name AS machine_name, r.agent_state, r.session_state,
                       (r.machine_id IS NOT NULL) AS unattended_agent
                  FROM robots r
                  LEFT JOIN machines m ON m.id = r.machine_id
                 WHERE r.tenant_id = ?
                   AND EXISTS (SELECT 1 FROM folder_robots fr WHERE fr.robot_id = r.id AND fr.folder_id IN %s)
                 ORDER BY lower(r.name)
                """.formatted(folders), args.toArray());
    }

    // ----------------------------------------------------------------- catatan

    /** Catatan job dari proses yang boleh dipakai aplikasi; terbaru lebih dulu. */
    public List<Map<String, Object>> findLogs(UUID tenantId, UUID appId, UUID jobId, Collection<String> levels,
                                              Instant from, Instant to, int limit) {
        List<Object> args = new ArrayList<>(List.of(tenantId));
        String allowed = ExternalAppRepository.processAllowed(args, appId);
        StringBuilder filter = new StringBuilder();

        if (jobId != null) {
            filter.append(" AND l.job_id = ?");
            args.add(jobId);
        }
        if (levels != null && !levels.isEmpty()) {
            filter.append(" AND l.level IN (").append(Database.placeholders(levels.size())).append(")");
            args.addAll(levels);
        }
        if (from != null) {
            filter.append(" AND l.logged_at >= ?");
            args.add(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        }
        if (to != null) {
            filter.append(" AND l.logged_at < ?");
            args.add(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        }
        args.add(limit);

        return database.queryRows("""
                SELECT l.id, l.level, l.message, l.robot_name, l.machine_name, l.process_name, l.job_id,
                       j.folder_id, l.logged_at, l.fields::text AS fields
                  FROM logs l
                  JOIN jobs j ON j.id = l.job_id
                  JOIN processes p ON p.tenant_id = j.tenant_id AND p.folder_id = j.folder_id AND p.name = j.process_name
                 WHERE l.tenant_id = ? AND %s%s
                 ORDER BY l.id DESC
                 LIMIT ?
                """.formatted(allowed, filter), args.toArray());
    }

    // ----------------------------------------------------------------- audit dan kalender

    public List<Map<String, Object>> findAudit(UUID tenantId, String component, Instant from, Instant to, int limit) {
        List<Object> args = new ArrayList<>(List.of(tenantId));
        StringBuilder filter = new StringBuilder();

        if (component != null) {
            filter.append(" AND component = ?");
            args.add(component);
        }
        if (from != null) {
            filter.append(" AND created_at >= ?");
            args.add(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        }
        if (to != null) {
            filter.append(" AND created_at < ?");
            args.add(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        }
        args.add(limit);

        return database.queryRows("""
                SELECT id, created_at, username, component, action, target, detail, http_status, error_code
                  FROM audit_logs
                 WHERE tenant_id = ?%s
                 ORDER BY id DESC
                 LIMIT ?
                """.formatted(filter), args.toArray());
    }

    public Optional<UUID> findCalendarTenant(UUID calendarId) {
        return database.query("SELECT tenant_id FROM calendars WHERE id = ?",
                (rs, rowNumber) -> rs.getObject(1, UUID.class), calendarId).stream().findFirst();
    }
}
