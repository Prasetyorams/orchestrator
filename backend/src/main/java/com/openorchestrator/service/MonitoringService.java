package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.common.Timestamps;
import com.openorchestrator.config.OpenOrchestratorProperties;
import com.openorchestrator.model.MonitoringInterval;
import com.openorchestrator.model.MonitoringInterval.Range;
import com.openorchestrator.repository.MonitoringRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.security.PermissionChecker;
import com.openorchestrator.security.Permissions;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.ZonedDateTime;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Halaman Pemantauan sebuah folder: ikhtisar, mesin, proses, antrean, dan SLA.
 *
 * <p>Semuanya keadaan folder yang dibuka; {@code includeSubfolders} menambahkan
 * subfolder yang juga boleh dibuka orangnya.
 */
@Service
@RequiredArgsConstructor
public class MonitoringService {

    static final int RUNNING_JOB_LIMIT = 10;

    private final MonitoringRepository monitoringRepository;
    private final FolderAccessService folderAccessService;
    private final PermissionChecker permissionChecker;
    private final OpenOrchestratorProperties properties;
    private final Clock clock;

    /** {@code transactions} null untuk peran yang tidak boleh membaca antrean. */
    public Map<String, Object> getOverview(OpenOrchestratorPrincipal principal, String folderId) {
        UUID tenantId = principal.tenantId();
        Set<UUID> folders = folderAccessService.resolveFolderScope(principal, folderId, false);

        Map<String, Object> overview = new LinkedHashMap<>();
        overview.put("jobStates", monitoringRepository.countUnfinishedJobs(tenantId, folders));
        overview.put("jobHistory", monitoringRepository.countFinishedJobs(tenantId, folders));
        overview.put("transactions", permissionChecker.isAllowed(principal, Permissions.of("queues", Permissions.READ))
                ? itemTimeline(tenantId, folders, MonitoringInterval.DAY.endingAt(ZonedDateTime.now(clock)))
                : null);

        return overview;
    }

    public List<Map<String, Object>> getMachines(OpenOrchestratorPrincipal principal, String folderId,
                                                 boolean includeSubfolders) {
        return monitoringRepository.findMachines(principal.tenantId(),
                folderAccessService.resolveFolderScope(principal, folderId, includeSubfolders),
                properties.agent().offlineAfter().toSeconds(), properties.robot().heartbeatTimeout().toSeconds());
    }

    public Map<String, Object> getProcesses(OpenOrchestratorPrincipal principal, String folderId,
                                            boolean includeSubfolders, String interval) {
        UUID tenantId = principal.tenantId();
        Set<UUID> folders = folderAccessService.resolveFolderScope(principal, folderId, includeSubfolders);
        Range range = resolveRange(interval);

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("processes", monitoringRepository.findProcessStatuses(tenantId, folders, range.from()));
        result.put("jobStates", monitoringRepository.countUnfinishedJobs(tenantId, folders));
        result.put("runningJobs", monitoringRepository.findLongestRunningJobs(tenantId, folders, RUNNING_JOB_LIMIT));
        result.put("completedJobs", timeline(range, List.of("successful", "faulted", "stopped"),
                monitoringRepository.countFinishedJobsByPoint(tenantId, folders, range)));

        return result;
    }

    public Map<String, Object> getQueues(OpenOrchestratorPrincipal principal, String folderId,
                                         boolean includeSubfolders, String interval) {
        UUID tenantId = principal.tenantId();
        Set<UUID> folders = folderAccessService.resolveFolderScope(principal, folderId, includeSubfolders);
        Range range = resolveRange(interval);

        List<Map<String, Object>> queues = monitoringRepository.findQueueActivity(tenantId, folders, range.from());
        for (Map<String, Object> queue : queues) queue.put("status", queueStatus(queue));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("queues", queues);
        result.put("transactions", itemTimeline(tenantId, folders, range));

        return result;
    }

    public List<Map<String, Object>> getQueueSla(OpenOrchestratorPrincipal principal, String folderId,
                                                 boolean includeSubfolders) {
        List<Map<String, Object>> queues = monitoringRepository.findSlaForecasts(principal.tenantId(),
                folderAccessService.resolveFolderScope(principal, folderId, includeSubfolders));
        for (Map<String, Object> queue : queues) queue.put("status", slaStatus(queue));

        return queues;
    }

    /** Yang paling perlu dilihat menang: terlambat, gagal, segera terlambat, lalu berjalan biasa. */
    static String queueStatus(Map<String, Object> queue) {
        if (count(queue, "overdue") > 0) return "OVERDUE";
        if (count(queue, "failed") > 0) return "FAILED";
        if (count(queue, "atRisk") > 0) return "AT_RISK";
        if (count(queue, "inProgress") + count(queue, "added") + count(queue, "finished") > 0) return "PROCESSING";

        return "NO_CHANGES";
    }

    /**
     * Butir yang sudah lewat batasnya tetap terlihat walau lama pengerjaannya belum
     * diketahui; tanpa itu dan tanpa riwayat, tidak ada yang bisa diperkirakan.
     */
    static String slaStatus(Map<String, Object> queue) {
        if (queue.get("slaMinutes") == null) return "NO_SLA";
        if (count(queue, "outSla") + count(queue, "slaBreaches") > 0) return "BREACH";
        if (count(queue, "atRisk") + count(queue, "riskBreaches") > 0) return "RISK";
        if (queue.get("handlingSeconds") == null) return "NO_SLA";

        return "OK";
    }

    private Range resolveRange(String interval) {
        return MonitoringInterval.parse(interval)
                .orElseThrow(() -> ApiException.badRequest("Rentang waktu tidak dikenal."))
                .endingAt(ZonedDateTime.now(clock));
    }

    private Map<String, Object> itemTimeline(UUID tenantId, Set<UUID> folders, Range range) {
        return timeline(range, List.of("successful", "failed", "abandoned"),
                monitoringRepository.countFinishedItemsByPoint(tenantId, folders, range));
    }

    /** Satu baris per titik grafik; titik tanpa data tetap ada sebagai nol. */
    static Map<String, Object> timeline(Range range, List<String> series, List<Map<String, Object>> rows) {
        List<Map<String, Object>> points = new ArrayList<>();

        for (int i = 0; i < range.points(); i++) {
            Map<String, Object> point = new LinkedHashMap<>();
            point.put("start", Timestamps.format(range.pointStart(i)));
            for (String name : series) point.put(name, 0L);
            points.add(point);
        }

        for (Map<String, Object> row : rows) {
            Map<String, Object> point = points.get((int) count(row, "point"));
            for (String name : series) point.put(name, count(row, name));
        }

        Map<String, Object> timeline = new LinkedHashMap<>();
        timeline.put("from", Timestamps.format(range.from()));
        timeline.put("until", Timestamps.format(range.until()));
        timeline.put("points", points);

        return timeline;
    }

    private static long count(Map<String, Object> row, String column) {
        return row.get(column) instanceof Number number ? number.longValue() : 0;
    }
}
