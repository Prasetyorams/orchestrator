package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.request.NextQueueItemRequest;
import com.openorchestrator.dto.request.QueueItemResultRequest;
import com.openorchestrator.dto.request.QueueSlaRequest;
import com.openorchestrator.repository.AlertRepository;
import com.openorchestrator.repository.ProcessRepository;
import com.openorchestrator.repository.QueueRepository;
import com.openorchestrator.repository.QueueRepository.AbandonedItem;
import com.openorchestrator.repository.QueueRepository.QueueItemSummary;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.support.RecordingDatabase;
import com.openorchestrator.support.TestProperties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.time.Duration;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** V15: butir antrean dicatat milik job-nya, dan hasil hanya diterima untuk butir yang sedang diproses. */
class QueueServiceTest {

    private static final UUID TENANT = UUID.randomUUID();
    private static final UUID JOB = UUID.randomUUID();
    private static final String ITEM = UUID.randomUUID().toString();

    private final RecordingDatabase database = new RecordingDatabase();

    private final OpenOrchestratorPrincipal user =
            new OpenOrchestratorPrincipal(UUID.randomUUID(), TENANT, "fajar", "Administrator");
    private final OpenOrchestratorPrincipal executor =
            OpenOrchestratorPrincipal.executor(UUID.randomUUID(), TENANT, "R-01", JOB, UUID.randomUUID());

    private static final UUID QUEUE_FOLDER = UUID.randomUUID();
    private final OpenOrchestratorPrincipal assistant = new OpenOrchestratorPrincipal(UUID.randomUUID(), TENANT, "dina",
            "Administrator", OpenOrchestratorPrincipal.Kind.USER, null, null, null, null, null, UUID.randomUUID(), null);

    /** Folder robot di balik token, dan izin queues.delete pengguna; diatur tiap uji hapus. */
    private Set<UUID> robotFolders = Set.of(QUEUE_FOLDER);
    private boolean mayDelete = true;

    private final FolderAccessService folderAccess = new FolderAccessService(null, (principal, permission) -> true) {
        @Override
        public Set<UUID> robotFolders(OpenOrchestratorPrincipal principal) {
            return robotFolders;
        }

        @Override
        public Map<String, Object> requireAccessibleFolder(OpenOrchestratorPrincipal principal, UUID folderId) {
            return Map.of();
        }
    };

    private QueueService service(QueueItemSummary item, List<AbandonedItem> abandoned) {
        QueueRepository queues = new QueueRepository(database) {
            @Override
            public Optional<UUID> findFolderId(UUID tenantId, String queueName) {
                return Optional.of(QUEUE_FOLDER);
            }

            @Override
            public int deleteItem(UUID tenantId, UUID itemId) {
                super.deleteItem(tenantId, itemId);
                return 1;
            }

            @Override
            public Optional<QueueItemSummary> findItemSummary(UUID tenantId, UUID itemId) {
                return Optional.ofNullable(item);
            }

            @Override
            public List<AbandonedItem> abandonStale(long olderThanSeconds, String exception) {
                super.abandonStale(olderThanSeconds, exception);
                return abandoned;
            }
        };
        ProcessRepository processes = new ProcessRepository(database) {
            @Override
            public boolean existsInFolder(UUID tenantId, String name, UUID folderId) {
                return "Proses Tagihan".equals(name) && QUEUE_FOLDER.equals(folderId);
            }
        };
        return new QueueService(queues, processes, new AlertRepository(database), folderAccess,
                (principal, permission) -> !"queues.delete".equals(permission) || mayDelete,
                TestProperties.defaults(), event -> { });
    }

    private QueueService service(QueueItemSummary item) {
        return service(item, List.of());
    }

    private static QueueItemSummary item(String status, UUID jobId) {
        return new QueueItemSummary("Tagihan", 0, "INV-1", status, jobId);
    }

    private static QueueItemResultRequest result(String status) {
        return QueueItemResultRequest.fromBody(Map.of("status", status));
    }

    @Test
    @DisplayName("diambil Executor: job_id diisi dengan job-nya")
    void executorClaimRecordsJob() {
        service(null).claimNextItem(executor, "Tagihan", NextQueueItemRequest.fromBody(Map.of("robotName", "R-01")));

        String sql = database.statementContaining("UPDATE queue_items");
        assertTrue(sql.contains("job_id = ?"));
        assertEquals(JOB, database.argumentsOf("UPDATE queue_items").get(1));
    }

    @Test
    @DisplayName("diambil pengguna atau robot v1: job_id NULL")
    void userClaimHasNoJob() {
        service(null).claimNextItem(user, "Tagihan", NextQueueItemRequest.fromBody(Map.of("robotName", "PC-01")));

        assertNull(database.argumentsOf("UPDATE queue_items").get(1));
    }

    @Test
    @DisplayName("hasil untuk butir yang sudah dilepas (NEW): 409, tidak ada yang ditulis")
    void resultForReleasedItemRejected() {
        ApiException error = assertThrows(ApiException.class,
                () -> service(item("NEW", null)).reportResult(executor, ITEM, result("SUCCESSFUL")));

        assertEquals(HttpStatus.CONFLICT, error.status());
        assertEquals(QueueService.ITEM_NOT_IN_PROGRESS, error.errorCode());
        assertTrue(database.statementsContaining("UPDATE queue_items").isEmpty());
    }

    @Test
    @DisplayName("SLA antrean (V33): proses di folder antreannya, dan batas berisiko lebih pendek dari SLA")
    void slaIsValidated() {
        for (QueueSlaRequest invalid : List.of(new QueueSlaRequest(0, null, "Proses Tagihan"),
                new QueueSlaRequest(60, 60, "Proses Tagihan"), new QueueSlaRequest(60, 30, null),
                new QueueSlaRequest(60, 30, "Proses folder lain"))) {
            assertEquals(HttpStatus.BAD_REQUEST, assertThrows(ApiException.class,
                    () -> service(null).updateSla(user, "Tagihan", invalid)).status());
        }
        assertTrue(database.statementsContaining("UPDATE queues").isEmpty());

        service(null).updateSla(user, "Tagihan", new QueueSlaRequest(60, 30, " Proses Tagihan "));
        assertEquals(List.of(60, 30, "Proses Tagihan", TENANT, "Tagihan"), database.argumentsOf("UPDATE queues"));
    }

    @Test
    @DisplayName("SLA kosong mematikan SLA antrean itu, proses dan batas berisikonya ikut dikosongkan")
    void emptySlaIsRemoved() {
        service(null).updateSla(user, "Tagihan", new QueueSlaRequest(null, 30, "Proses Tagihan"));

        assertEquals(Arrays.asList(null, null, null, TENANT, "Tagihan"), database.argumentsOf("UPDATE queues"));
    }

    @Test
    @DisplayName("hapus butir oleh robot: hanya yang NEW, dan hanya di folder robotnya")
    void robotDeletesOnlyNewItems() {
        for (OpenOrchestratorPrincipal robot : List.of(executor, assistant)) {
            mayDelete = false;
            service(item("NEW", null)).deleteItem(robot, ITEM);
        }
        assertEquals(2, database.statementsContaining("DELETE FROM queue_items").size());

        for (String status : List.of("IN_PROGRESS", "SUCCESSFUL", "FAILED", "RETRIED", "ABANDONED")) {
            ApiException error = assertThrows(ApiException.class,
                    () -> service(item(status, null)).deleteItem(executor, ITEM));
            assertEquals(HttpStatus.CONFLICT, error.status());
            assertEquals(QueueService.ITEM_NOT_NEW, error.errorCode());
            assertEquals(status, error.state());
        }

        robotFolders = Set.of(UUID.randomUUID());
        assertEquals(HttpStatus.NOT_FOUND, assertThrows(ApiException.class,
                () -> service(item("NEW", null)).deleteItem(assistant, ITEM)).status(), "antrean folder lain");
        assertEquals(2, database.statementsContaining("DELETE FROM queue_items").size(), "penolakan tidak menghapus");
    }

    @Test
    @DisplayName("hapus butir oleh pengguna: tetap butuh queues.delete, status apa pun")
    void userDeleteUnchanged() {
        service(item("SUCCESSFUL", null)).deleteItem(user, ITEM);
        assertEquals(1, database.statementsContaining("DELETE FROM queue_items").size());

        mayDelete = false;
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ApiException.class,
                () -> service(item("NEW", null)).deleteItem(user, ITEM)).status());
        assertEquals(1, database.statementsContaining("DELETE FROM queue_items").size());
    }

    @Test
    @DisplayName("hasil untuk butir yang sudah ABANDONED: 409")
    void resultForAbandonedItemRejected() {
        ApiException error = assertThrows(ApiException.class,
                () -> service(item("ABANDONED", null)).reportResult(user, ITEM, result("SUCCESSFUL")));

        assertEquals(QueueService.ITEM_NOT_IN_PROGRESS, error.errorCode());
    }

    @Test
    @DisplayName("Executor melaporkan butir yang dipegang job lain: 409")
    void resultFromOtherJobRejected() {
        ApiException error = assertThrows(ApiException.class,
                () -> service(item("IN_PROGRESS", UUID.randomUUID())).reportResult(executor, ITEM, result("SUCCESSFUL")));

        assertEquals(QueueService.ITEM_HELD_BY_OTHER_JOB, error.errorCode());
        assertTrue(database.statementsContaining("UPDATE queue_items").isEmpty());
    }

    @Test
    @DisplayName("butir yang sedang diproses job ini: hasilnya dicatat")
    void resultFromOwningJobAccepted() {
        service(item("IN_PROGRESS", JOB)).reportResult(executor, ITEM, result("SUCCESSFUL"));

        assertEquals(1, database.statementsContaining("ended_at = now()").size());
    }

    @Test
    @DisplayName("pengguna boleh melaporkan butir yang dipegang job (tanpa token job, tidak bisa dicocokkan)")
    void userMayReportJobItem() {
        service(item("IN_PROGRESS", JOB)).reportResult(user, ITEM, result("SUCCESSFUL"));

        assertEquals(1, database.statementsContaining("ended_at = now()").size());
    }

    @Test
    @DisplayName("penyapu: batas 24 jam dikirim dalam detik; satu peringatan per penyewa")
    void sweeperAlertsOncePerTenant() {
        UUID other = UUID.randomUUID();
        int abandoned = service(null, List.of(
                new AbandonedItem(TENANT, "Tagihan", "A"),
                new AbandonedItem(TENANT, "Faktur", "B"),
                new AbandonedItem(other, "Tagihan", "C"))).abandonStaleItems();

        assertEquals(3, abandoned);
        assertEquals(86_400L, database.argumentsOf("SET status = 'ABANDONED'").get(1));
        List<String> alerts = database.statementsContaining("INSERT INTO alerts");
        assertEquals(2, alerts.size());
    }

    @Test
    @DisplayName("penyapu tanpa butir tertahan: tidak ada peringatan")
    void sweeperQuietWhenNothing() {
        assertEquals(0, service(null).abandonStaleItems());
        assertTrue(database.statementsContaining("INSERT INTO alerts").isEmpty());
    }

    @Test
    @DisplayName("keterangan batas waktu: jam bila bulat, selain itu menit")
    void describesDuration() {
        assertEquals("24 jam", QueueService.describe(Duration.ofHours(24)));
        assertEquals("90 menit", QueueService.describe(Duration.ofMinutes(90)));
    }
}
