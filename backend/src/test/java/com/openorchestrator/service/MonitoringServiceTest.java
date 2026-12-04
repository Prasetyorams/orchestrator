package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.model.MonitoringInterval;
import com.openorchestrator.model.MonitoringInterval.Range;
import com.openorchestrator.repository.FolderRepository;
import com.openorchestrator.repository.MonitoringRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.support.RecordingDatabase;
import com.openorchestrator.support.TestProperties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Halaman Pemantauan: rentang grafik, cakupan folder, dan keadaan antrean. */
class MonitoringServiceTest {

    private static final ZoneId WIB = ZoneId.of("Asia/Jakarta");
    private static final UUID ROOT = UUID.randomUUID();
    private static final UUID ASSIGNED_CHILD = UUID.randomUUID();
    private static final UUID OTHER_CHILD = UUID.randomUUID();

    private final RecordingDatabase database = new RecordingDatabase();
    private final OpenOrchestratorPrincipal user =
            new OpenOrchestratorPrincipal(UUID.randomUUID(), UUID.randomUUID(), "budi", "Automation User");

    private boolean mayReadQueues = true;

    /** Pohon folder: ROOT berisi dua subfolder, dan orangnya hanya ditugaskan ke ROOT dan salah satunya. */
    private MonitoringService service() {
        FolderRepository folders = new FolderRepository(null) {
            @Override
            public Optional<Map<String, Object>> findById(UUID tenantId, UUID folderId) {
                return Optional.of(new HashMap<>(Map.of("id", folderId.toString())));
            }

            @Override
            public Set<UUID> findAssignedFolderIds(UUID tenantId, UUID userId) {
                return Set.of(ROOT, ASSIGNED_CHILD);
            }

            @Override
            public Optional<Map<String, Object>> findPersonal(UUID tenantId, UUID userId) {
                return Optional.empty();
            }

            @Override
            public Set<UUID> findDescendantIds(UUID tenantId, UUID folderId) {
                return Set.of(ASSIGNED_CHILD, OTHER_CHILD);
            }
        };

        return new MonitoringService(new MonitoringRepository(database),
                new FolderAccessService(folders, (principal, permission) -> false),
                (principal, permission) -> mayReadQueues, TestProperties.defaults(), Clock.fixed(wib("17:40"), WIB));
    }

    private static Instant wib(String time) {
        return LocalDateTime.parse("2026-12-04T" + time).atZone(WIB).toInstant();
    }

    @Test
    @DisplayName("satu hari terakhir: 24 titik satu jam, titik terakhir memuat saat ini")
    void dayRangeEndsAtNextFullHour() {
        Range range = MonitoringInterval.DAY.endingAt(wib("17:40").atZone(WIB));

        assertEquals(wib("18:00"), range.until());
        assertEquals(wib("18:00").minusSeconds(86_400), range.from());
        assertEquals(wib("17:00"), range.pointStart(range.points() - 1));
    }

    @Test
    @DisplayName("rentang bulanan jatuh di tengah malam zona tampilan, bukan UTC")
    void monthRangeUsesLocalMidnight() {
        Range range = MonitoringInterval.MONTH.endingAt(wib("01:30").atZone(WIB));

        assertEquals(wib("00:00"), range.pointStart(range.points() - 1));
        assertEquals(30, range.points());
    }

    @Test
    @DisplayName("titik tanpa data tetap ada sebagai nol")
    void emptyPointsAreZero() {
        Range range = MonitoringInterval.HOUR.endingAt(wib("17:40").atZone(WIB));
        Map<String, Object> timeline = MonitoringService.timeline(range, List.of("successful", "faulted"),
                List.of(Map.of("point", 2, "successful", 3L, "faulted", 1L)));

        List<?> points = (List<?>) timeline.get("points");
        assertEquals(12, points.size());
        assertEquals(3L, ((Map<?, ?>) points.get(2)).get("successful"));
        assertEquals(0L, ((Map<?, ?>) points.get(3)).get("successful"));
        assertTrue(points.stream().allMatch(point -> ((Map<?, ?>) point).get("start") != null));
    }

    @Test
    @DisplayName("subfolder ikut hanya kalau diminta, dan hanya yang boleh dibuka orangnya")
    void subfoldersFollowAccess() {
        service().getMachines(user, ROOT.toString(), false);
        assertEquals(List.of(user.tenantId(), ROOT), database.lastArguments());

        service().getMachines(user, ROOT.toString(), true);
        assertTrue(database.lastArguments().containsAll(List.of(ROOT, ASSIGNED_CHILD)));
        assertFalse(database.lastArguments().contains(OTHER_CHILD));
    }

    @Test
    @DisplayName("tanpa folder, folder yang tidak ditugaskan, dan rentang tidak dikenal ditolak")
    void invalidRequestsRejected() {
        assertEquals(HttpStatus.BAD_REQUEST,
                assertThrows(ApiException.class, () -> service().getOverview(user, " ")).status());
        assertEquals(HttpStatus.FORBIDDEN,
                assertThrows(ApiException.class, () -> service().getOverview(user, OTHER_CHILD.toString())).status());
        assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ApiException.class,
                () -> service().getQueues(user, ROOT.toString(), false, "2y")).status());
        assertTrue(database.statements.isEmpty());
    }

    @Test
    @DisplayName("ikhtisar tidak menyertakan transaksi untuk peran tanpa izin antrean")
    void overviewHidesTransactions() {
        assertNotNull(service().getOverview(user, ROOT.toString()).get("transactions"));

        mayReadQueues = false;
        assertNull(service().getOverview(user, ROOT.toString()).get("transactions"));
    }

    @Test
    @DisplayName("keadaan antrean: yang paling perlu dilihat menang")
    void queueStatusPrecedence() {
        assertEquals("OVERDUE", MonitoringService.queueStatus(Map.of("overdue", 1L, "failed", 2L, "atRisk", 1L)));
        assertEquals("FAILED", MonitoringService.queueStatus(Map.of("failed", 2L, "atRisk", 1L)));
        assertEquals("AT_RISK", MonitoringService.queueStatus(Map.of("atRisk", 1L, "added", 4L)));
        assertEquals("PROCESSING", MonitoringService.queueStatus(Map.of("added", 4L)));
        assertEquals("NO_CHANGES", MonitoringService.queueStatus(Map.of("remaining", 4L)));
    }

    @Test
    @DisplayName("keadaan SLA: pelanggaran terlihat walau lama pengerjaannya belum diketahui")
    void slaStatusPrecedence() {
        assertEquals("NO_SLA", MonitoringService.slaStatus(Map.of("handlingSeconds", 5L)));
        assertEquals("NO_SLA", MonitoringService.slaStatus(Map.of("slaMinutes", 60)));
        assertEquals("BREACH", MonitoringService.slaStatus(Map.of("slaMinutes", 60, "outSla", 1L)));
        assertEquals("RISK", MonitoringService.slaStatus(Map.of("slaMinutes", 60, "riskBreaches", 1L)));
        assertEquals("OK", MonitoringService.slaStatus(Map.of("slaMinutes", 60, "handlingSeconds", 5L)));
    }
}
