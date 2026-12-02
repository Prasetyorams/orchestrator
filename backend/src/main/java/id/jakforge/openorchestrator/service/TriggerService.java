package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.common.ApiException;
import id.jakforge.openorchestrator.common.Cron;
import id.jakforge.openorchestrator.common.Uuids;
import id.jakforge.openorchestrator.dto.request.SaveTriggerRequest;
import id.jakforge.openorchestrator.dto.response.TriggerSaveResponse;
import id.jakforge.openorchestrator.dto.response.TriggerToggleResponse;
import id.jakforge.openorchestrator.model.TriggerDefinition;
import id.jakforge.openorchestrator.repository.CalendarRepository;
import id.jakforge.openorchestrator.repository.QueueRepository;
import id.jakforge.openorchestrator.repository.TriggerRepository;
import id.jakforge.openorchestrator.repository.TriggerRepository.TriggerSchedule;
import id.jakforge.openorchestrator.security.OpenOrchestratorPrincipal;
import id.jakforge.openorchestrator.security.PermissionChecker;
import id.jakforge.openorchestrator.security.Permissions;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.DateTimeException;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Aturan tentang pemicu terjadwal: membuat, mengubah, menyalakan, menghapus.
 *
 * <p>Pemicu tinggal di folder PROSESNYA, dan namanya unik di folder itu.
 * Menjalankan pemicu yang jatuh tempo ada di {@link TriggerFiringService}.
 */
@Service
@RequiredArgsConstructor
public class TriggerService {

    private static final String TRIGGER_NOT_FOUND = "Pemicu tidak ada.";

    private final TriggerRepository triggerRepository;
    private final CalendarRepository calendarRepository;
    private final ProcessService processService;
    private final NextRunCalculator nextRunCalculator;
    private final FolderAccessService folderAccessService;
    private final PermissionChecker permissionChecker;
    private final QueueRepository queueRepository;

    /** Selang pemeriksaan pemicu antrean (V25), detik. */
    static final int MIN_CHECK_INTERVAL_SECONDS = 5;
    static final int MAX_CHECK_INTERVAL_SECONDS = 3600;

    /**
     * Tanpa {@code folderId}: pemicu seluruh penyewa.
     *
     * <p>Menyimpan membawa {@code folderId} di badan, mengalihkan dan menghapus
     * membawa {@code ?folderId=}. Tanpa itu, yang dimaksud adalah pemicu
     * bernama itu di mana pun ia berada (lihat {@link FolderLocations#resolve}).
     */
    public List<Map<String, Object>> findAll(OpenOrchestratorPrincipal principal, String folderId) {
        return triggerRepository.findAll(principal.tenantId(),
                folderAccessService.resolveFolderFilter(principal, folderId));
    }

    /**
     * Simpan pemicu di folder prosesnya.
     *
     * <p>triggers.create untuk yang baru, triggers.update untuk yang sudah ada.
     */
    @Transactional
    public TriggerSaveResponse save(OpenOrchestratorPrincipal principal, SaveTriggerRequest request) {
        UUID tenantId = principal.tenantId();
        UUID requestedFolder = folderAccessService.resolveFolderFilter(principal, request.folderId());

        // Cron DIVALIDASI di sini, bukan dibiarkan sampai penjadwal. Ekspresi
        // yang salah baru ketahuan pada putaran penjadwal berikutnya, dan orang
        // yang menekan "Buat pemicu" sudah pergi.
        if (request.isQueue()) validateQueueNumbers(request);

        if (request.usesCron() && !Cron.isValid(request.cron())) {
            throw ApiException.badRequest("Ekspresi cron tidak sah: " + request.cron()
                    + ". Bentuknya lima ruas: menit jam tanggal bulan hari, "
                    + "mis. \"0 7 * * 1-5\" untuk tiap hari kerja pukul 07:00.");
        }

        if (!request.isQueue() && !request.usesCron() && request.intervalMinutes() < NextRunCalculator.MIN_INTERVAL_MINUTES) {
            throw ApiException.badRequest("Selang waktu minimal 1 menit.");
        }

        // Nama zona diperiksa juga. Penjadwal memang jatuh ke UTC untuk nama
        // yang tidak dikenal, tapi jatuh diam-diam berarti pemicunya berjalan
        // tujuh jam meleset tanpa ada yang tahu sebabnya.
        if (!SaveTriggerRequest.DEFAULT_TIMEZONE.equals(request.timezone()) && !isKnownZone(request.timezone())) {
            throw ApiException.badRequest("Zona waktu tidak dikenal: '" + request.timezone()
                    + "'. Pakai nama IANA, mis. \"Asia/Jakarta\".");
        }

        UUID folder = processService.resolveProcessFolder(tenantId, request.processName(), requestedFolder);

        if (folder == null) {
            throw ApiException.badRequest(requestedFolder == null
                    ? "Proses '" + request.processName() + "' belum diterbitkan ke OpenOrchestrator."
                    : "Proses '" + request.processName() + "' tidak ada di folder ini.");
        }

        UUID calendarId = resolveCalendar(tenantId, request.calendarId());
        String sessionPolicy = SessionPolicies.storedOverride(request.sessionPolicy());

        // Antreannya harus di folder yang sama dengan prosesnya: job yang dibuat
        // berjalan di folder itu, dan robotnya mengambil butir dari antrean itu.
        if (request.isQueue() && !folder.equals(queueRepository.findFolderId(tenantId, request.queueName()).orElse(null))) {
            throw ApiException.badRequest("Antrean '" + request.queueName() + "' tidak ada di folder proses ini.");
        }

        // Pemicu antrean tidak punya jadwal (V25): penjadwal waktu tidak menyentuhnya.
        OffsetDateTime nextRunAt = request.isQueue() ? null
                : nextRunCalculator.nextRun(request.cron(), request.intervalMinutes(),
                        Cron.zoneOrUtc(request.timezone()), calendarRepository.findDates(calendarId));

        boolean alreadyExists = triggerRepository.existsInFolder(tenantId, folder, request.name());
        permissionChecker.requireSave(principal, Permissions.TRIGGERS, alreadyExists);

        if (alreadyExists) {
            triggerRepository.update(tenantId, folder, request.toDefinition(calendarId, sessionPolicy), nextRunAt);
        } else {
            triggerRepository.insert(tenantId, folder, request.toDefinition(calendarId, sessionPolicy), nextRunAt);
        }

        return new TriggerSaveResponse(true, String.valueOf(nextRunAt));
    }

    /**
     * Nyalakan atau matikan.
     *
     * <p>Waktu jalan berikutnya dihitung ULANG saat dinyalakan, bukan dipakai
     * yang tersimpan. Pemicu yang dimatikan seminggu lalu menyimpan waktu yang
     * sudah lewat, dan menyalakannya kembali akan membuatnya langsung berjalan
     * — biasanya bukan itu yang dimaksud orang yang menekan tombolnya.
     */
    @Transactional
    public TriggerToggleResponse toggle(OpenOrchestratorPrincipal principal, String name, String folderId) {
        UUID tenantId = principal.tenantId();
        UUID folder = resolveTriggerFolder(tenantId, name, folderAccessService.resolveFolderFilter(principal, folderId));

        TriggerSchedule schedule = triggerRepository.findSchedule(tenantId, folder, name)
                .orElseThrow(() -> ApiException.notFound(TRIGGER_NOT_FOUND));

        boolean enable = !schedule.enabled();

        OffsetDateTime nextRunAt = enable && !TriggerDefinition.QUEUE_TYPE.equals(schedule.type())
                ? nextRunCalculator.nextRun(schedule.cron(), schedule.intervalMinutes(),
                        Cron.zoneOrUtc(schedule.timezone()), calendarRepository.findDates(schedule.calendarId()))
                : null;

        triggerRepository.setEnabled(tenantId, folder, name, enable, nextRunAt);

        return new TriggerToggleResponse(true, enable);
    }

    public void delete(OpenOrchestratorPrincipal principal, String name, String folderId) {
        UUID tenantId = principal.tenantId();
        UUID folder = resolveTriggerFolder(tenantId, name, folderAccessService.resolveFolderFilter(principal, folderId));

        if (triggerRepository.delete(tenantId, folder, name) == 0) {
            throw ApiException.notFound(TRIGGER_NOT_FOUND);
        }
    }

    /**
     * Kalender hari non-kerja yang dipilih (V16), atau null. Id yang tidak
     * dikenal ditolak di sini: pemicu yang diam-diam tanpa kalender akan
     * berjalan di hari libur.
     */
    private static void validateQueueNumbers(SaveTriggerRequest request) {
        if (request.queueName() == null) {
            throw ApiException.badRequest("Pemicu antrean butuh nama antrean (queueName).");
        }
        if (request.minNumberOfItems() < 1 || request.itemsActivationThreshold() < 1
                || request.maxNumberOfPendingAndRunningJobsAllowed() < 1) {
            throw ApiException.badRequest("Jumlah minimum butir, ambang butir per job, dan batas job aktif paling"
                    + " kecil 1.");
        }
        if (request.checkIntervalSeconds() < MIN_CHECK_INTERVAL_SECONDS
                || request.checkIntervalSeconds() > MAX_CHECK_INTERVAL_SECONDS) {
            throw ApiException.badRequest("Selang pemeriksaan antrean harus " + MIN_CHECK_INTERVAL_SECONDS + " sampai "
                    + MAX_CHECK_INTERVAL_SECONDS + " detik.");
        }
    }

    private UUID resolveCalendar(UUID tenantId, String calendarId) {
        if (calendarId == null) return null;

        UUID id = Uuids.parseOrNull(calendarId);
        if (id == null || !calendarRepository.exists(tenantId, id)) {
            throw ApiException.badRequest("Kalender hari non-kerja tidak ada: '" + calendarId + "'.");
        }

        return id;
    }

    /** Folder pemicu yang dimaksud; aturannya sama dengan proses ({@link FolderLocations#resolve}). */
    private UUID resolveTriggerFolder(UUID tenantId, String name, UUID folderId) {
        UUID folder = FolderLocations.resolve(triggerRepository.findLocations(tenantId, name), folderId,
                "Pemicu '" + name + "' ada di beberapa folder. Sebutkan foldernya.");

        if (folder == null) throw ApiException.notFound(TRIGGER_NOT_FOUND);

        return folder;
    }

    private static boolean isKnownZone(String zoneName) {
        if (zoneName == null || zoneName.isBlank()) return false;

        try {
            ZoneId.of(zoneName.trim());
            return true;
        } catch (DateTimeException e) {
            return false;
        }
    }
}
