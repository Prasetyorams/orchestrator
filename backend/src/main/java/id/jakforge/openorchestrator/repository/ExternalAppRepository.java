package id.jakforge.openorchestrator.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/**
 * Aplikasi eksternal (V27): data aplikasi, scope, batasan folder/proses, job
 * yang dibuatnya, dan jejak panggilannya di audit_logs.
 *
 * <p>Kolom client_secret_hash tidak pernah ikut SELECT daftar atau rincian;
 * hanya {@link #findCredentials} yang membacanya, untuk penerbitan token.
 */
@Repository
@RequiredArgsConstructor
public class ExternalAppRepository {

    public static final String ACTIVE = "Active";
    public static final String INACTIVE = "Inactive";
    public static final String DELETED = "Deleted";

    private static final String COLUMNS = """
            a.id, a.name, a.description, a.client_id, a.status, a.token_ttl_seconds, a.created_by, a.created_at,
            a.updated_at, a.last_token_at, a.last_used_at, a.secret_created_at, a.secret_expires_at,
            ARRAY(SELECT s.scope FROM external_app_scopes s WHERE s.app_id = a.id ORDER BY s.scope) AS scopes,
            (SELECT count(*) FROM external_app_folders f WHERE f.app_id = a.id) AS folder_count,
            (SELECT count(*) FROM external_app_processes p WHERE p.app_id = a.id) AS process_count
            """;

    /**
     * Proses {@code p} boleh dipakai aplikasi itu: kalau ada daftar proses,
     * harus di daftar itu; kalau ada daftar folder, foldernya harus di daftar
     * itu; tanpa keduanya, tidak ada yang boleh. Argumennya (enam kali Id
     * aplikasi) ditambahkan ke {@code args}.
     */
    static String processAllowed(List<Object> args, UUID appId) {
        for (int i = 0; i < 6; i++) args.add(appId);
        return """
                (EXISTS (SELECT 1 FROM external_app_processes ap WHERE ap.app_id = ?)
                   OR EXISTS (SELECT 1 FROM external_app_folders af WHERE af.app_id = ?))
                AND (NOT EXISTS (SELECT 1 FROM external_app_processes ap WHERE ap.app_id = ?)
                     OR p.id IN (SELECT ap.process_id FROM external_app_processes ap WHERE ap.app_id = ?))
                AND (NOT EXISTS (SELECT 1 FROM external_app_folders af WHERE af.app_id = ?)
                     OR p.folder_id IN (SELECT af.folder_id FROM external_app_folders af WHERE af.app_id = ?))""";
    }

    /** Yang dibutuhkan penerbitan token dari satu client ID. */
    public record Credentials(UUID id, UUID tenantId, String name, String secretHash, String status,
                              int tokenTtlSeconds, int generation, Instant secretExpiresAt, Set<String> scopes) {
    }

    /** Keadaan aplikasi yang diperiksa di setiap panggilan API eksternal. */
    public record AuthState(UUID tenantId, String name, String status, int generation, Set<String> scopes) {
    }

    private final Database database;

    // ----------------------------------------------------------------- dasbor

    public List<Map<String, Object>> findAll(UUID tenantId, String search, String status) {
        List<Object> args = new ArrayList<>(List.of(tenantId));
        StringBuilder where = new StringBuilder("a.tenant_id = ? AND a.status <> 'Deleted'");

        if (status != null) {
            where.append(" AND a.status = ?");
            args.add(status);
        }
        if (search != null && !search.isBlank()) {
            where.append(" AND (a.name ILIKE ? ESCAPE '\\' OR a.client_id ILIKE ? ESCAPE '\\'")
                    .append(" OR a.description ILIKE ? ESCAPE '\\')");
            String pattern = "%" + LogRepository.escapeLike(search.trim()) + "%";
            args.add(pattern);
            args.add(pattern);
            args.add(pattern);
        }

        return database.queryRows("SELECT " + COLUMNS + " FROM external_apps a WHERE " + where
                + " ORDER BY a.created_at DESC", args.toArray());
    }

    public Optional<Map<String, Object>> findById(UUID tenantId, UUID id) {
        return database.queryRow("SELECT " + COLUMNS + """
                 FROM external_apps a WHERE a.tenant_id = ? AND a.id = ? AND a.status <> 'Deleted'
                """, tenantId, id);
    }

    public List<Map<String, Object>> findFolders(UUID appId) {
        return database.queryRows("""
                SELECT f.id, f.name FROM external_app_folders x JOIN folders f ON f.id = x.folder_id
                 WHERE x.app_id = ? ORDER BY lower(f.name)
                """, appId);
    }

    public List<Map<String, Object>> findProcesses(UUID appId) {
        return database.queryRows("""
                SELECT p.id, p.name, p.folder_id, f.name AS folder_name
                  FROM external_app_processes x
                  JOIN processes p ON p.id = x.process_id
                  JOIN folders f ON f.id = p.folder_id
                 WHERE x.app_id = ? ORDER BY lower(f.name), lower(p.name)
                """, appId);
    }

    /** Folder dan proses penyewa untuk pilihan batasan di formulir. */
    public Map<String, Object> findCatalog(UUID tenantId) {
        return Map.of(
                "folders", database.queryRows("""
                        SELECT id, name, parent_id FROM folders WHERE tenant_id = ? AND owner_id IS NULL
                         ORDER BY lower(name)
                        """, tenantId),
                "processes", database.queryRows("""
                        SELECT p.id, p.name, p.folder_id, f.name AS folder_name
                          FROM processes p JOIN folders f ON f.id = p.folder_id
                         WHERE p.tenant_id = ? AND f.owner_id IS NULL
                         ORDER BY lower(f.name), lower(p.name)
                        """, tenantId));
    }

    public boolean nameExists(UUID tenantId, String name, UUID exceptId) {
        return database.exists("""
                SELECT count(*) FROM external_apps
                 WHERE tenant_id = ? AND lower(name) = lower(?) AND status <> 'Deleted' AND id IS DISTINCT FROM ?
                """, tenantId, name, exceptId);
    }

    /** Folder bersama (bukan pribadi) penyewa ini yang ada di daftar; yang lain dibuang pemanggil sebagai galat. */
    public Set<UUID> findSharedFolderIds(UUID tenantId, Collection<UUID> ids) {
        if (ids.isEmpty()) return Set.of();
        List<Object> args = new ArrayList<>(List.of(tenantId));
        args.addAll(ids);
        return new LinkedHashSet<>(database.query("SELECT id FROM folders WHERE tenant_id = ? AND owner_id IS NULL"
                        + " AND id IN (" + Database.placeholders(ids.size()) + ")",
                (rs, rowNumber) -> rs.getObject(1, UUID.class), args.toArray()));
    }

    /** Proses penyewa ini yang ada di daftar, Id → folder-nya. */
    public Map<UUID, UUID> findProcessFolders(UUID tenantId, Collection<UUID> ids) {
        if (ids.isEmpty()) return Map.of();
        List<Object> args = new ArrayList<>(List.of(tenantId));
        args.addAll(ids);
        Map<UUID, UUID> result = new java.util.LinkedHashMap<>();
        database.query("""
                SELECT p.id, p.folder_id FROM processes p JOIN folders f ON f.id = p.folder_id
                 WHERE p.tenant_id = ? AND f.owner_id IS NULL AND p.id IN (%s)
                """.formatted(Database.placeholders(ids.size())), (rs, rowNumber) -> {
            result.put(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class));
            return null;
        }, args.toArray());
        return result;
    }

    public void insert(UUID id, UUID tenantId, String name, String description, String clientId, String secretHash,
                       String status, int tokenTtlSeconds, String createdBy, OffsetDateTime secretExpiresAt) {
        database.update("""
                INSERT INTO external_apps (id, tenant_id, name, description, client_id, client_secret_hash, status,
                                           token_ttl_seconds, created_by, secret_expires_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, id, tenantId, name, description, clientId, secretHash, status, tokenTtlSeconds, createdBy,
                secretExpiresAt);
    }

    public int update(UUID tenantId, UUID id, String name, String description, int tokenTtlSeconds) {
        return database.update("""
                UPDATE external_apps SET name = ?, description = ?, token_ttl_seconds = ?, updated_at = now()
                 WHERE tenant_id = ? AND id = ? AND status <> 'Deleted'
                """, name, description, tokenTtlSeconds, tenantId, id);
    }

    public void replaceScopes(UUID appId, Collection<String> scopes) {
        database.update("DELETE FROM external_app_scopes WHERE app_id = ?", appId);
        for (String scope : scopes) {
            database.update("INSERT INTO external_app_scopes (app_id, scope) VALUES (?, ?)", appId, scope);
        }
    }

    public void replaceFolders(UUID appId, Collection<UUID> folderIds) {
        database.update("DELETE FROM external_app_folders WHERE app_id = ?", appId);
        for (UUID folderId : folderIds) {
            database.update("INSERT INTO external_app_folders (app_id, folder_id) VALUES (?, ?)", appId, folderId);
        }
    }

    public void replaceProcesses(UUID appId, Collection<UUID> processIds) {
        database.update("DELETE FROM external_app_processes WHERE app_id = ?", appId);
        for (UUID processId : processIds) {
            database.update("INSERT INTO external_app_processes (app_id, process_id) VALUES (?, ?)", appId, processId);
        }
    }

    /**
     * Aktif atau nonaktif. Menonaktifkan menaikkan generasi token: token yang
     * sudah terbit berhenti berlaku seketika.
     */
    public int setStatus(UUID tenantId, UUID id, String status) {
        return database.update("""
                UPDATE external_apps
                   SET status = ?, updated_at = now(),
                       token_generation = token_generation + CASE WHEN ? = 'Active' THEN 0 ELSE 1 END
                 WHERE tenant_id = ? AND id = ? AND status <> 'Deleted'
                """, status, status, tenantId, id);
    }

    /** Secret baru; semua token lama berhenti berlaku. */
    public int rotateSecret(UUID tenantId, UUID id, String secretHash, OffsetDateTime expiresAt) {
        return database.update("""
                UPDATE external_apps
                   SET client_secret_hash = ?, secret_created_at = now(), secret_expires_at = ?,
                       token_generation = token_generation + 1, updated_at = now()
                 WHERE tenant_id = ? AND id = ? AND status <> 'Deleted'
                """, secretHash, expiresAt, tenantId, id);
    }

    /** Dihapus lunak: jejak audit dan kaitan job tetap ada, secret-nya dibuang, tokennya mati. */
    public int softDelete(UUID tenantId, UUID id) {
        return database.update("""
                UPDATE external_apps
                   SET status = 'Deleted', client_secret_hash = NULL, deleted_at = now(), updated_at = now(),
                       token_generation = token_generation + 1
                 WHERE tenant_id = ? AND id = ? AND status <> 'Deleted'
                """, tenantId, id);
    }

    /** Job aplikasi ini yang belum berakhir. */
    public int countActiveJobs(UUID appId) {
        return database.queryScalar("""
                SELECT count(*) FROM external_app_jobs x JOIN jobs j ON j.id = x.job_id
                 WHERE x.app_id = ? AND j.state NOT IN ('SUCCESSFUL', 'FAULTED', 'STOPPED')
                """, appId).map(value -> ((Number) value).intValue()).orElse(0);
    }

    /** Jejak panggilan terbaru aplikasi ini (tanpa rahasia: memang tidak pernah dicatat). */
    public List<Map<String, Object>> findRecentAudit(UUID tenantId, UUID appId, int limit) {
        return database.queryRows("""
                SELECT action, detail, http_status, error_code, resource_id, correlation_id, created_at
                  FROM audit_logs WHERE tenant_id = ? AND external_app_id = ?
                 ORDER BY id DESC LIMIT ?
                """, tenantId, appId, limit);
    }

    public void insertAudit(UUID tenantId, UUID appId, String appName, String action, String detail,
                            Integer httpStatus, String correlationId, String errorCode, String resourceId) {
        database.update("""
                INSERT INTO audit_logs (tenant_id, username, component, action, target, detail, created_at,
                                        external_app_id, http_status, correlation_id, error_code, resource_id)
                VALUES (?, ?, 'Aplikasi Eksternal', ?, ?, ?, now(), ?, ?, ?, ?, ?)
                """, tenantId, cut(appName, 80), cut(action, 60), cut(appName, 400), cut(detail, 600), appId,
                httpStatus, cut(correlationId, 64), cut(errorCode, 60), cut(resourceId, 100));
    }

    /** Perubahan dari dasbor: oleh pengguna itu, pada aplikasi itu. */
    public void insertManagementAudit(UUID tenantId, UUID appId, String username, String action, String appName,
                                      String detail) {
        database.update("""
                INSERT INTO audit_logs (tenant_id, username, component, action, target, detail, created_at,
                                        external_app_id)
                VALUES (?, ?, 'Aplikasi Eksternal', ?, ?, ?, now(), ?)
                """, tenantId, cut(username, 80), cut(action, 60), cut(appName, 400), cut(detail, 600), appId);
    }

    // ----------------------------------------------------------------- token

    public Optional<Credentials> findCredentials(String clientId) {
        return database.query("""
                SELECT a.id, a.tenant_id, a.name, a.client_secret_hash, a.status, a.token_ttl_seconds,
                       a.token_generation, a.secret_expires_at,
                       ARRAY(SELECT s.scope FROM external_app_scopes s WHERE s.app_id = a.id) AS scopes
                  FROM external_apps a WHERE a.client_id = ?
                """, (rs, rowNumber) -> {
            OffsetDateTime expires = rs.getObject("secret_expires_at", OffsetDateTime.class);
            return new Credentials(rs.getObject("id", UUID.class), rs.getObject("tenant_id", UUID.class),
                    rs.getString("name"), rs.getString("client_secret_hash"), rs.getString("status"),
                    rs.getInt("token_ttl_seconds"), rs.getInt("token_generation"),
                    expires == null ? null : expires.toInstant(), scopesOf(rs.getArray("scopes")));
        }, clientId).stream().findFirst();
    }

    public void recordTokenIssued(UUID appId) {
        database.update("UPDATE external_apps SET last_token_at = now() WHERE id = ?", appId);
    }

    public Optional<AuthState> findAuthState(UUID appId) {
        return database.query("""
                SELECT a.tenant_id, a.name, a.status, a.token_generation,
                       ARRAY(SELECT s.scope FROM external_app_scopes s WHERE s.app_id = a.id) AS scopes
                  FROM external_apps a WHERE a.id = ?
                """, (rs, rowNumber) -> new AuthState(rs.getObject(1, UUID.class), rs.getString(2), rs.getString(3),
                rs.getInt(4), scopesOf(rs.getArray(5))), appId).stream().findFirst();
    }

    /** Paling sering sekali semenit: setiap panggilan API tidak perlu menulis baris aplikasinya. */
    public void touchLastUsed(UUID appId) {
        database.update("""
                UPDATE external_apps SET last_used_at = now()
                 WHERE id = ? AND (last_used_at IS NULL OR last_used_at < now() - interval '1 minute')
                """, appId);
    }

    // ----------------------------------------------------------------- API eksternal

    /** Proses yang boleh dipakai aplikasi ini, beserta paketnya. */
    public List<Map<String, Object>> findAccessibleProcesses(UUID tenantId, UUID appId, UUID processId) {
        List<Object> args = new ArrayList<>(List.of(tenantId));
        String allowed = processAllowed(args, appId);
        String one = "";
        if (processId != null) {
            one = " AND p.id = ?";
            args.add(processId);
        }

        return database.queryRows("""
                SELECT p.id, p.name, p.folder_id, f.name AS folder_name, p.description, p.package_name,
                       p.package_version, k.entry_point, (k.id IS NOT NULL) AS deployable
                  FROM processes p
                  JOIN folders f ON f.id = p.folder_id AND f.owner_id IS NULL
                  LEFT JOIN packages k ON k.tenant_id = p.tenant_id AND k.name = p.package_name
                                      AND k.version = p.package_version
                 WHERE p.tenant_id = ? AND %s%s
                 ORDER BY lower(f.name), lower(p.name)
                """.formatted(allowed, one), args.toArray());
    }

    /** Folder yang boleh dilihat aplikasi: daftar foldernya, atau folder dari daftar prosesnya. */
    public List<Map<String, Object>> findAccessibleFolders(UUID appId) {
        return database.queryRows("""
                SELECT f.id, f.name FROM folders f
                 WHERE f.id IN (SELECT folder_id FROM external_app_folders WHERE app_id = ?)
                    OR (NOT EXISTS (SELECT 1 FROM external_app_folders WHERE app_id = ?)
                        AND f.id IN (SELECT p.folder_id FROM processes p
                                      JOIN external_app_processes x ON x.process_id = p.id
                                     WHERE x.app_id = ?))
                 ORDER BY lower(f.name)
                """, appId, appId, appId);
    }

    /**
     * Robot Unattended yang benar-benar bisa mengambil job folder ini: robot
     * Robot Agent (terikat mesin), ditugaskan ke folder itu, dan mesinnya
     * terdaftar serta aktif di folder itu (aturan klaim V12). Satu baris per
     * robot: id dan nama robot, id dan nama mesinnya.
     */
    public List<Map<String, Object>> findUnattendedTargets(UUID folderId) {
        return database.queryRows("""
                SELECT r.id AS robot_id, r.name AS robot_name, m.id AS machine_id, m.name AS machine_name
                  FROM folder_robots fr
                  JOIN robots r ON r.id = fr.robot_id
                  JOIN folder_machines fm ON fm.folder_id = fr.folder_id AND fm.machine_id = r.machine_id
                  JOIN machines m ON m.id = r.machine_id
                 WHERE fr.folder_id = ? AND r.machine_id IS NOT NULL AND r.type = 'Unattended' AND m.state = 'Active'
                 ORDER BY lower(r.name)
                """, folderId);
    }

    public Optional<Map<String, Object>> findJobByKey(UUID appId, String idempotencyKey) {
        return database.queryRow("""
                SELECT job_id, request_sha256 FROM external_app_jobs WHERE app_id = ? AND idempotency_key = ?
                """, appId, idempotencyKey);
    }

    public void insertJobLink(UUID jobId, UUID appId, String idempotencyKey, String requestSha256) {
        database.update("""
                INSERT INTO external_app_jobs (job_id, app_id, idempotency_key, request_sha256) VALUES (?, ?, ?, ?)
                """, jobId, appId, idempotencyKey, requestSha256);
    }

    /** Kunci transaksi per (aplikasi, Idempotency-Key): permintaan kembar menunggu yang pertama selesai. */
    public void lockIdempotencyKey(UUID appId, String idempotencyKey) {
        database.queryScalar("SELECT pg_advisory_xact_lock(hashtextextended(?, 0))", appId + "|" + idempotencyKey);
    }

    private static final String JOB_COLUMNS = """
            j.id, j.state, j.process_name, p.id AS process_id, j.folder_id, j.created_at, j.started_at, j.ended_at,
            j.error_code, NULLIF(j.robot_name, '') AS robot_name,
            COALESCE(j.machine_name, j.target_machine_name) AS machine_name
            """;

    /** Job aplikasi ini — dan hanya kalau prosesnya masih boleh dipakai aplikasi ini. */
    public Optional<Map<String, Object>> findJob(UUID tenantId, UUID appId, UUID jobId) {
        List<Object> args = new ArrayList<>(List.of(tenantId, appId, jobId));
        String allowed = processAllowed(args, appId);

        return database.queryRow("""
                SELECT %s
                  FROM external_app_jobs x
                  JOIN jobs j ON j.id = x.job_id
                  JOIN processes p ON p.tenant_id = j.tenant_id AND p.folder_id = j.folder_id AND p.name = j.process_name
                 WHERE j.tenant_id = ? AND x.app_id = ? AND j.id = ? AND %s
                """.formatted(JOB_COLUMNS, allowed), args.toArray());
    }

    /** Halaman job aplikasi ini; saringan yang null tidak membatasi. */
    public List<Map<String, Object>> searchJobs(UUID tenantId, UUID appId, UUID folderId, UUID processId,
                                                Collection<String> states, Instant from, Instant to, int limit,
                                                int offset, boolean countOnly) {
        List<Object> args = new ArrayList<>(List.of(appId, tenantId));
        String allowed = processAllowed(args, appId);
        StringBuilder filter = new StringBuilder();

        if (folderId != null) {
            filter.append(" AND j.folder_id = ?");
            args.add(folderId);
        }
        if (processId != null) {
            filter.append(" AND p.id = ?");
            args.add(processId);
        }
        if (states != null && !states.isEmpty()) {
            filter.append(" AND j.state IN (").append(Database.placeholders(states.size())).append(")");
            args.addAll(states);
        }
        if (from != null) {
            filter.append(" AND j.created_at >= ?");
            args.add(OffsetDateTime.ofInstant(from, ZoneOffset.UTC));
        }
        if (to != null) {
            filter.append(" AND j.created_at < ?");
            args.add(OffsetDateTime.ofInstant(to, ZoneOffset.UTC));
        }

        String select = countOnly ? "count(*) AS total" : JOB_COLUMNS;
        String page = countOnly ? "" : " ORDER BY j.created_at DESC, j.id LIMIT " + limit + " OFFSET " + offset;

        return database.queryRows("""
                SELECT %s
                  FROM external_app_jobs x
                  JOIN jobs j ON j.id = x.job_id
                  JOIN processes p ON p.tenant_id = j.tenant_id AND p.folder_id = j.folder_id AND p.name = j.process_name
                 WHERE x.app_id = ? AND j.tenant_id = ? AND %s%s%s
                """.formatted(select, allowed, filter, page), args.toArray());
    }

    // ----------------------------------------------------------------- bantu

    private static Set<String> scopesOf(java.sql.Array array) throws java.sql.SQLException {
        Set<String> scopes = new LinkedHashSet<>();
        if (array == null) return scopes;
        for (Object scope : (Object[]) array.getArray()) scopes.add((String) scope);
        return scopes;
    }

    private static String cut(String text, int max) {
        return text == null || text.length() <= max ? text : text.substring(0, max);
    }
}
