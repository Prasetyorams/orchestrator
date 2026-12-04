package com.openorchestrator.repository;

import com.openorchestrator.model.JobCommands;
import com.openorchestrator.model.JobState;
import com.openorchestrator.model.MachineStates;
import com.openorchestrator.model.MonitoringInterval.Range;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Kueri halaman Pemantauan sebuah folder.
 *
 * <p>Terpisah dari repository lain dengan alasan yang sama seperti
 * {@link DashboardRepository}: bentuknya ditentukan layarnya, bukan tabelnya.
 *
 * <p>Setiap kueri menerima {@code folderIds} — folder yang dibuka, dan subfoldernya
 * kalau diminta. Tidak pernah kosong, jadi tidak pernah berarti seluruh penyewa.
 */
@Repository
@RequiredArgsConstructor
public class MonitoringRepository {

    /** Dijeda dari dasbor lalu diminta lanjut, tapi robotnya belum melaporkan sudah lanjut. */
    private static final String RESUMING =
            "(NOT j.pause_requested AND j.pause_source = '" + JobCommands.SOURCE_DASHBOARD + "')";

    private static final String PAUSED = "(j.state = 'RUNNING' AND j.paused_at IS NOT NULL)";

    /** Dipegang robot dan benar-benar bekerja: bukan yang dijeda, bukan yang sedang dihentikan. */
    private static final String EXECUTING =
            "(j.state IN " + JobRepository.HELD_STATES + " AND j.state <> 'STOPPING' AND NOT " + PAUSED + ")";

    /** Butir yang dilaporkan RETRIED gagal juga: yang dicoba lagi adalah butir lain. */
    private static final String FAILED_ITEM = "i.status IN ('FAILED', 'RETRIED')";

    /** Banyaknya butir berhasil terakhir yang dirata-rata menjadi lama pengerjaan per butir. */
    private static final int HANDLING_TIME_SAMPLE = 100;

    private final Database database;

    // -----------------------------------------------------------------
    // Pekerjaan
    // -----------------------------------------------------------------

    /** Pekerjaan yang belum selesai, per keadaan. Setiap pekerjaan dihitung di satu keadaan saja. */
    public Map<String, Object> countUnfinishedJobs(UUID tenantId, Collection<UUID> folderIds) {
        return database.queryRow("""
                SELECT count(*) FILTER (WHERE %1$s)                                                        AS running,
                       count(*) FILTER (WHERE j.state = 'PENDING')                                         AS pending,
                       count(*) FILTER (WHERE j.state = 'STOPPING' AND j.kill_requested_at IS NULL)        AS stopping,
                       count(*) FILTER (WHERE j.state = 'STOPPING' AND j.kill_requested_at IS NOT NULL)    AS terminating,
                       count(*) FILTER (WHERE %2$s AND NOT COALESCE(%3$s, FALSE))                          AS suspended,
                       count(*) FILTER (WHERE %2$s AND COALESCE(%3$s, FALSE))                              AS resumed
                  FROM jobs j
                 WHERE j.tenant_id = ? AND j.folder_id IN (%4$s) AND j.ended_at IS NULL
                """.formatted(EXECUTING, PAUSED, RESUMING, Database.placeholders(folderIds.size())),
                args(tenantId, folderIds)).orElseGet(LinkedHashMap::new);
    }

    /** Pekerjaan yang sudah selesai dan masih tersimpan, per hasil. */
    public Map<String, Object> countFinishedJobs(UUID tenantId, Collection<UUID> folderIds) {
        return database.queryRow("""
                SELECT count(*) FILTER (WHERE j.state = 'SUCCESSFUL') AS successful,
                       count(*) FILTER (WHERE j.state = 'FAULTED')    AS faulted,
                       count(*) FILTER (WHERE j.state = 'STOPPED')    AS stopped
                  FROM jobs j
                 WHERE j.tenant_id = ? AND j.folder_id IN (%s)
                """.formatted(Database.placeholders(folderIds.size())),
                args(tenantId, folderIds)).orElseGet(LinkedHashMap::new);
    }

    /** Pekerjaan selesai per titik grafik. Titik tanpa pekerjaan tidak ada di hasilnya. */
    public List<Map<String, Object>> countFinishedJobsByPoint(UUID tenantId, Collection<UUID> folderIds, Range range) {
        return database.queryRows("""
                SELECT floor(extract(epoch FROM j.ended_at - ?::timestamptz) / ?)::int AS point,
                       count(*) FILTER (WHERE j.state = 'SUCCESSFUL') AS successful,
                       count(*) FILTER (WHERE j.state = 'FAULTED')    AS faulted,
                       count(*) FILTER (WHERE j.state = 'STOPPED')    AS stopped
                  FROM jobs j
                 WHERE j.tenant_id = ? AND j.folder_id IN (%s) AND j.ended_at >= ? AND j.ended_at < ?
                 GROUP BY 1
                """.formatted(Database.placeholders(folderIds.size())),
                args(utc(range.from()), range.step().toSeconds(), tenantId, folderIds, utc(range.from()),
                        utc(range.until())));
    }

    /** Pekerjaan yang sedang dikerjakan robot, yang paling lama berjalan lebih dulu. */
    public List<Map<String, Object>> findLongestRunningJobs(UUID tenantId, Collection<UUID> folderIds, int limit) {
        return database.queryRows("""
                SELECT j.id, j.process_name, j.robot_name, j.started_at,
                       extract(epoch FROM now() - j.started_at)::bigint AS running_seconds
                  FROM jobs j
                 WHERE j.tenant_id = ? AND j.folder_id IN (%s) AND %s AND j.started_at IS NOT NULL
                 ORDER BY j.started_at
                 LIMIT ?
                """.formatted(Database.placeholders(folderIds.size()), EXECUTING), args(tenantId, folderIds, limit));
    }

    /**
     * Setiap proses dengan keadaannya: yang sedang terjadi lebih dulu, lalu hasil
     * pekerjaan terakhirnya di dalam rentang itu.
     */
    public List<Map<String, Object>> findProcessStatuses(UUID tenantId, Collection<UUID> folderIds, Instant from) {
        return database.queryRows("""
                SELECT p.id, p.name, p.folder_id, f.name AS folder_name,
                       CASE WHEN count(*) FILTER (WHERE %1$s OR j.state = 'STOPPING') > 0 THEN 'EXECUTING'
                            WHEN count(*) FILTER (WHERE %2$s) > 0                         THEN 'SUSPENDED'
                            WHEN count(*) FILTER (WHERE j.state = 'PENDING') > 0          THEN 'WAITING'
                            ELSE COALESCE((array_agg(j.state ORDER BY j.ended_at DESC)
                                             FILTER (WHERE j.ended_at IS NOT NULL))[1], 'NOT_EXECUTED')
                       END AS status
                  FROM processes p
                  JOIN folders f ON f.id = p.folder_id
                  LEFT JOIN jobs j ON j.tenant_id = p.tenant_id AND j.folder_id = p.folder_id
                                  AND j.process_name = p.name AND (j.ended_at IS NULL OR j.ended_at >= ?)
                 WHERE p.tenant_id = ? AND p.folder_id IN (%3$s)
                 GROUP BY p.id, p.name, p.folder_id, f.name
                 ORDER BY lower(p.name), lower(f.name)
                """.formatted(EXECUTING, PAUSED, Database.placeholders(folderIds.size())),
                args(utc(from), tenantId, folderIds));
    }

    // -----------------------------------------------------------------
    // Mesin
    // -----------------------------------------------------------------

    /**
     * Mesin yang terdaftar di folder-folder itu. {@code inUse} menghitung semua job
     * di mesin itu — runtime-nya dipakai bersama folder lain — kecuali Background
     * Process, yang tidak memakai runtime.
     */
    public List<Map<String, Object>> findMachines(UUID tenantId, Collection<UUID> folderIds, long agentOnlineSeconds,
                                                  long robotOnlineSeconds) {
        return database.queryRows("""
                SELECT m.id, m.name, %1$s AS hostname, m.type, %2$s AS status, m.slots AS runtimes,
                       LEAST(m.slots, (SELECT count(*) FROM jobs j
                                        WHERE j.tenant_id = m.tenant_id AND NOT j.is_background AND j.state IN %3$s
                                          AND (j.machine_id = m.id
                                               OR (j.machine_id IS NULL AND j.machine_name = m.name))))::int AS in_use,
                       GREATEST(m.last_agent_heartbeat_at,
                                (SELECT max(r.last_heartbeat_at) FROM robots r
                                  WHERE r.tenant_id = m.tenant_id AND r.machine_id IS NULL
                                    AND r.machine_name = m.name)) AS last_heartbeat_at
                  FROM machines m
                 WHERE m.tenant_id = ?
                   AND EXISTS (SELECT 1 FROM folder_machines fm
                                WHERE fm.machine_id = m.id AND fm.folder_id IN (%4$s))
                 ORDER BY lower(m.name)
                """.formatted(MachineStates.hostnameSql("m"),
                MachineStates.statusSql("m", agentOnlineSeconds, robotOnlineSeconds),
                JobState.sqlList(JobState.HELD), Database.placeholders(folderIds.size())), args(tenantId, folderIds));
    }

    // -----------------------------------------------------------------
    // Antrean
    // -----------------------------------------------------------------

    /**
     * Setiap antrean dengan hitungan yang menentukan keadaannya di dalam rentang itu.
     * Butir tanpa SLA tidak pernah terlambat.
     */
    public List<Map<String, Object>> findQueueActivity(UUID tenantId, Collection<UUID> folderIds, Instant from) {
        return database.queryRows("""
                SELECT q.id, q.name, q.folder_id, f.name AS folder_name,
                       count(*) FILTER (WHERE i.status = 'NEW')         AS remaining,
                       count(*) FILTER (WHERE i.status = 'IN_PROGRESS') AS in_progress,
                       count(*) FILTER (WHERE i.created_at >= w.start)  AS added,
                       count(*) FILTER (WHERE i.ended_at >= w.start)    AS finished,
                       count(*) FILTER (WHERE i.ended_at >= w.start AND %1$s) AS failed,
                       count(*) FILTER (WHERE i.status IN ('NEW', 'IN_PROGRESS')
                                          AND i.created_at < now() - make_interval(mins => q.sla_minutes)) AS overdue,
                       count(*) FILTER (WHERE i.status IN ('NEW', 'IN_PROGRESS')
                                          AND i.created_at < now() - make_interval(mins => q.risk_sla_minutes)
                                          AND i.created_at >= now() - make_interval(mins => q.sla_minutes)) AS at_risk
                  FROM queues q
                  JOIN folders f ON f.id = q.folder_id
                 CROSS JOIN (SELECT ?::timestamptz AS start) w
                  LEFT JOIN queue_items i ON i.tenant_id = q.tenant_id AND i.queue_name = q.name
                                         AND (i.status IN ('NEW', 'IN_PROGRESS') OR i.created_at >= w.start
                                              OR i.ended_at >= w.start)
                 WHERE q.tenant_id = ? AND q.folder_id IN (%2$s)
                 GROUP BY q.id, q.name, q.folder_id, f.name
                 ORDER BY lower(q.name)
                """.formatted(FAILED_ITEM, Database.placeholders(folderIds.size())),
                args(utc(from), tenantId, folderIds));
    }

    /** Butir yang selesai diproses per titik grafik. Titik tanpa butir tidak ada di hasilnya. */
    public List<Map<String, Object>> countFinishedItemsByPoint(UUID tenantId, Collection<UUID> folderIds, Range range) {
        return database.queryRows("""
                SELECT floor(extract(epoch FROM i.ended_at - ?::timestamptz) / ?)::int AS point,
                       count(*) FILTER (WHERE i.status = 'SUCCESSFUL') AS successful,
                       count(*) FILTER (WHERE %s)                      AS failed,
                       count(*) FILTER (WHERE i.status = 'ABANDONED')  AS abandoned
                  FROM queue_items i
                  JOIN queues q ON q.tenant_id = i.tenant_id AND q.name = i.queue_name
                 WHERE i.tenant_id = ? AND q.folder_id IN (%s) AND i.ended_at >= ? AND i.ended_at < ?
                 GROUP BY 1
                """.formatted(FAILED_ITEM, Database.placeholders(folderIds.size())),
                args(utc(range.from()), range.step().toSeconds(), tenantId, folderIds, utc(range.from()),
                        utc(range.until())));
    }

    /**
     * Prakiraan SLA setiap antrean.
     *
     * <p>Butir yang belum selesai diurutkan seperti robot mengambilnya. Dengan
     * {@code n} robot, butir ke-{@code k} selesai sesudah {@code ceil(k / n)} kali
     * lama pengerjaan rata-rata; kalau itu melewati batasnya, butir itu diperkirakan
     * terlambat. Tanpa robot yang berjalan, semuanya diperkirakan terlambat. Robot
     * yang dibutuhkan adalah jumlah terkecil yang menyelamatkan setiap butir yang
     * belum terlambat — paling banyak satu robot per butir: lebih dari itu menganggur.
     */
    public List<Map<String, Object>> findSlaForecasts(UUID tenantId, Collection<UUID> folderIds) {
        return database.queryRows("""
                WITH queue AS (
                    SELECT q.id, q.tenant_id, q.name, q.folder_id, f.name AS folder_name,
                           q.sla_process_name AS process_name, q.sla_minutes, q.risk_sla_minutes,
                           q.sla_minutes * 60 AS sla, q.risk_sla_minutes * 60 AS risk,
                           (SELECT count(*) FROM jobs j
                             WHERE j.tenant_id = q.tenant_id AND j.folder_id = q.folder_id
                               AND j.process_name = q.sla_process_name AND %1$s) AS robots,
                           (SELECT avg(extract(epoch FROM s.ended_at - s.started_at))
                              FROM (SELECT x.started_at, x.ended_at FROM queue_items x
                                     WHERE x.tenant_id = q.tenant_id AND x.queue_name = q.name
                                       AND x.status = 'SUCCESSFUL' AND x.started_at IS NOT NULL
                                     ORDER BY x.ended_at DESC LIMIT %2$d) s) AS aht
                      FROM queues q
                      JOIN folders f ON f.id = q.folder_id
                     WHERE q.tenant_id = ? AND q.folder_id IN (%3$s)
                ), item AS (
                    SELECT q.id AS queue_id, q.sla, q.risk, q.robots, q.aht,
                           extract(epoch FROM now() - i.created_at) AS age,
                           row_number() OVER (PARTITION BY q.id
                                              ORDER BY i.status = 'NEW',
                                                       CASE i.priority WHEN 'High' THEN 0 WHEN 'Normal' THEN 1 ELSE 2 END,
                                                       i.created_at) AS position
                      FROM queue q
                      JOIN queue_items i ON i.tenant_id = q.tenant_id AND i.queue_name = q.name
                                        AND i.status IN ('NEW', 'IN_PROGRESS')
                     WHERE q.sla IS NOT NULL
                ), forecast AS (
                    SELECT i.*, CASE WHEN i.robots > 0 THEN i.age + ceil(i.position::numeric / i.robots) * i.aht
                                     ELSE 'Infinity'::numeric END AS finish_age
                      FROM item i
                ), total AS (
                    SELECT queue_id,
                           count(*) FILTER (WHERE age <= COALESCE(risk, sla))               AS in_sla,
                           count(*) FILTER (WHERE age > risk AND age <= sla)                AS at_risk,
                           count(*) FILTER (WHERE age > sla)                                AS out_sla,
                           count(*) FILTER (WHERE age <= risk AND finish_age > risk)        AS risk_breaches,
                           count(*) FILTER (WHERE age <= sla AND finish_age > sla)          AS sla_breaches,
                           max(LEAST(position, ceil(position * aht / GREATEST(risk - age, 0.001))))
                               FILTER (WHERE age <= risk)                                   AS risk_robots,
                           max(LEAST(position, ceil(position * aht / GREATEST(sla - age, 0.001))))
                               FILTER (WHERE age <= sla)                                    AS sla_robots
                      FROM forecast
                     GROUP BY queue_id
                )
                SELECT q.id, q.name, q.folder_id, q.folder_name, q.process_name, q.sla_minutes, q.risk_sla_minutes,
                       q.robots AS running_robots, round(q.aht)::bigint AS handling_seconds,
                       COALESCE(t.in_sla, 0) AS in_sla, COALESCE(t.at_risk, 0) AS at_risk,
                       COALESCE(t.out_sla, 0) AS out_sla, COALESCE(t.risk_breaches, 0) AS risk_breaches,
                       COALESCE(t.sla_breaches, 0) AS sla_breaches,
                       t.risk_robots::bigint AS risk_robots, t.sla_robots::bigint AS sla_robots
                  FROM queue q
                  LEFT JOIN total t ON t.queue_id = q.id
                 ORDER BY lower(q.name)
                """.formatted(EXECUTING, HANDLING_TIME_SAMPLE, Database.placeholders(folderIds.size())),
                args(tenantId, folderIds));
    }

    // -----------------------------------------------------------------

    private static OffsetDateTime utc(Instant instant) {
        return instant.atOffset(ZoneOffset.UTC);
    }

    /** Argumen kueri, dengan daftar folder dijabarkan menjadi satu argumen per folder. */
    private static Object[] args(Object... values) {
        List<Object> args = new ArrayList<>();

        for (Object value : values) {
            if (value instanceof Collection<?> collection) args.addAll(collection);
            else args.add(value);
        }

        return args.toArray();
    }
}
