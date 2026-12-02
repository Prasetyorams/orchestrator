package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.common.Cron;
import id.jakforge.openorchestrator.model.JobPriorities;
import id.jakforge.openorchestrator.repository.CalendarRepository;
import id.jakforge.openorchestrator.repository.JobRepository;
import id.jakforge.openorchestrator.repository.LogRepository;
import id.jakforge.openorchestrator.repository.ProcessRepository;
import id.jakforge.openorchestrator.repository.QueueRepository;
import id.jakforge.openorchestrator.repository.TriggerRepository;
import id.jakforge.openorchestrator.repository.TriggerRepository.QueueTrigger;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Pemicu antrean (V25), ala Queue Trigger UiPath: job dibuat menurut jumlah
 * butir NEW di antreannya.
 *
 * <pre>
 * desiredJobs = 1 + floor((newItems - minNumberOfItems) / itemsActivationThreshold)
 * jobsToStart = max(0, min(desiredJobs, maxJobs) - activeJobs)
 * </pre>
 *
 * <p>Dinilai saat butir masuk ke antreannya (sesudah commit, lewat
 * {@link QueueTriggerEvents}) dan tiap {@code check_interval_seconds} oleh
 * {@link TriggerScheduler} — yang kedua menangkap butir yang dilepas kembali
 * menjadi NEW dan job yang selesai sementara butirnya masih tersisa.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class QueueTriggerService {

    private final TriggerRepository triggerRepository;
    private final QueueRepository queueRepository;
    private final JobRepository jobRepository;
    private final ProcessRepository processRepository;
    private final CalendarRepository calendarRepository;
    private final LogRepository logRepository;
    private final NextRunCalculator nextRunCalculator;
    private final ApplicationEventPublisher events;

    /** Berapa job yang dibuat sekarang menurut rumus UiPath. */
    static int jobsToStart(int newItems, int activeJobs, int minNumberOfItems, int itemsActivationThreshold,
                           int maxJobs) {
        if (newItems < minNumberOfItems) return 0;

        int desired = 1 + (newItems - minNumberOfItems) / Math.max(1, itemsActivationThreshold);
        return Math.max(0, Math.min(desired, maxJobs) - activeJobs);
    }

    public List<UUID> findTriggersToCheck() {
        return triggerRepository.findQueueTriggersToCheck();
    }

    public List<UUID> findTriggersOf(UUID tenantId, String queueName) {
        return triggerRepository.findQueueTriggerIds(tenantId, queueName);
    }

    /**
     * Nilai satu pemicu antrean dan buat job-nya.
     *
     * <p>REQUIRES_NEW: dipanggil juga dari pendengar sesudah commit, saat
     * transaksi permintaan sudah selesai tetapi sumber dayanya masih terikat —
     * tanpa transaksi baru, job yang dibuat di sini ikut transaksi yang sudah
     * di-commit dan tidak pernah tersimpan.
     *
     * @return jumlah job yang dibuat
     */
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public int evaluate(UUID triggerId) {
        Optional<QueueTrigger> locked = triggerRepository.lockQueueTrigger(triggerId);
        if (locked.isEmpty()) return 0;

        QueueTrigger trigger = locked.get();
        triggerRepository.markChecked(trigger.id());

        if (!processRepository.existsInFolder(trigger.tenantId(), trigger.processName(), trigger.folderId())) {
            return 0;
        }

        if (NextRunCalculator.isNonWorkingDay(nextRunCalculator.now(), Cron.zoneOrUtc(trigger.timezone()),
                calendarRepository.findDates(trigger.calendarId()))) {
            return 0;
        }

        int newItems = queueRepository.countNew(trigger.tenantId(), trigger.queueName());
        int activeJobs = jobRepository.countActiveForTrigger(trigger.id());
        int count = jobsToStart(newItems, activeJobs, trigger.minNumberOfItems(), trigger.itemsActivationThreshold(),
                trigger.maxJobs());

        String priority = trigger.priority() == null ? TriggerFiringService.DEFAULT_PRIORITY
                : JobPriorities.storedOrNormal(trigger.priority());

        for (int i = 0; i < count; i++) {
            UUID jobId = UUID.randomUUID();

            jobRepository.insert(new JobRepository.NewJob(jobId, trigger.tenantId(), trigger.folderId(),
                    trigger.processName(), trigger.robotName(), null, null, TriggerFiringService.TRIGGER_JOB_SOURCE,
                    priority, "Dijadwalkan oleh pemicu antrean '" + trigger.name() + "' (antrean "
                            + trigger.queueName() + ").", null, null, trigger.sessionPolicy(), trigger.id(),
                    trigger.queueName()));
            logRepository.insertSystemEntry(trigger.tenantId(), "Pemicu antrean '" + trigger.name()
                    + "' menjadwalkan " + trigger.processName() + ": " + newItems + " butir baru di antrean "
                    + trigger.queueName() + ".", trigger.processName(), jobId);
            events.publishEvent(new AgentPushEvents.JobQueued(jobId));
        }

        if (count > 0) {
            log.info("Pemicu antrean '{}' membuat {} job ({} butir baru, {} job aktif).", trigger.name(), count,
                    newItems, activeJobs);
        }

        return count;
    }
}
