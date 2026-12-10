package com.openorchestrator.dto.request;

import com.openorchestrator.common.Strings;
import com.openorchestrator.model.TriggerDefinition;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

/**
 * Membuat atau menyunting pemicu (POST /api/triggers).
 *
 * <p>Dua cara menjadwalkan, dan keduanya ada karena tidak saling menggantikan:
 * SELANG ("tiap 15 menit") tidak menuntut siapa pun menulis cron, sedangkan
 * CRON bisa menyatakan "tiap hari kerja pukul 07:00" — yang tidak bisa
 * dinyatakan sebagai selang menit sama sekali.
 *
 * <p>Kalau keduanya diisi, cron yang menang; {@link #usesCron()} yang
 * memutuskan, dan hanya di satu tempat ini. Bentuk cron, selang, dan zona
 * waktunya diperiksa layanan.
 *
 * @param folderId   folder yang sedang dibuka; kosong berarti proses bernama itu
 *                   di mana pun ia berada
 * @param calendarId kalender hari non-kerja (V16); kosong berarti tanpa kalender
 * @param sessionPolicy kebijakan sesi sesudah job (V23): Inherited (kosong), Logoff, atau KeepLoggedIn
 * @param queueName  {@code type = "Queue"} (V25): antrean yang dipantau, di folder yang sama dengan prosesnya.
 *                   Cron dan selang diabaikan; angka-angkanya bawaan 1, 1, 1, dan 30 detik.
 * @param pendingTimeoutMinutes batas waktu menunggu job yang dibuatnya (V40); null = tanpa batas waktu.
 *                   Hanya pemicu waktu (selang dan cron); pemicu antrean membatasi job aktifnya sendiri.
 */
public record SaveTriggerRequest(
        @NotNull(message = "Nama pemicu wajib diisi.")
        String name,

        @NotNull(message = "processName wajib diisi.")
        String processName,

        String robotName,
        String type,
        String cron,
        Integer intervalMinutes,
        String priority,
        String timezone,
        String runtimeType,
        Boolean enabled,
        String folderId,
        String calendarId,
        String sessionPolicy,
        String queueName,
        Integer minNumberOfItems,
        Integer itemsActivationThreshold,
        Integer maxNumberOfPendingAndRunningJobsAllowed,
        Integer checkIntervalSeconds,
        Integer pendingTimeoutMinutes) {

    static final String CRON_TYPE = "Cron";
    static final String INTERVAL_TYPE = "Time";
    static final int DEFAULT_INTERVAL_MINUTES = 60;
    static final String DEFAULT_PRIORITY = "Normal";
    public static final String DEFAULT_TIMEZONE = "UTC";
    static final String DEFAULT_RUNTIME_TYPE = "Unattended";
    public static final int DEFAULT_CHECK_INTERVAL_SECONDS = 30;

    public SaveTriggerRequest {
        name = Strings.trimToNull(name);
        processName = Strings.trimToNull(processName);
        robotName = Strings.emptyToNull(robotName);
        cron = Strings.trimToNull(cron);
        type = Strings.defaultIfEmpty(type, cron != null ? CRON_TYPE : INTERVAL_TYPE);
        queueName = Strings.trimToNull(queueName);

        // Pemicu antrean tidak punya jadwal: cron yang ikut terkirim tidak boleh
        // membuatnya dinilai sebagai pemicu cron.
        if (TriggerDefinition.QUEUE_TYPE.equalsIgnoreCase(type.trim())) {
            type = TriggerDefinition.QUEUE_TYPE;
            cron = null;
            minNumberOfItems = minNumberOfItems == null ? 1 : minNumberOfItems;
            itemsActivationThreshold = itemsActivationThreshold == null ? 1 : itemsActivationThreshold;
            maxNumberOfPendingAndRunningJobsAllowed = maxNumberOfPendingAndRunningJobsAllowed == null
                    ? 1 : maxNumberOfPendingAndRunningJobsAllowed;
            checkIntervalSeconds = checkIntervalSeconds == null ? DEFAULT_CHECK_INTERVAL_SECONDS : checkIntervalSeconds;
            pendingTimeoutMinutes = null;
        } else {
            queueName = null;
            minNumberOfItems = null;
            itemsActivationThreshold = null;
            maxNumberOfPendingAndRunningJobsAllowed = null;
            checkIntervalSeconds = null;
        }
        intervalMinutes = intervalMinutes == null ? DEFAULT_INTERVAL_MINUTES : intervalMinutes;
        priority = Strings.defaultIfEmpty(priority, DEFAULT_PRIORITY);
        timezone = Strings.defaultIfEmpty(timezone, DEFAULT_TIMEZONE);
        runtimeType = Strings.defaultIfEmpty(runtimeType, DEFAULT_RUNTIME_TYPE);
        enabled = enabled == null || enabled;
        folderId = Strings.emptyToNull(folderId);
        calendarId = Strings.trimToNull(calendarId);
    }

    public boolean usesCron() {
        return cron != null && !cron.isBlank();
    }

    public boolean isQueue() {
        return TriggerDefinition.QUEUE_TYPE.equals(type);
    }

    /**
     * Isi pemicu yang disimpan, tanpa folder (folder diputuskan layanan);
     * kalender dan kebijakan sesi sudah diperiksa layanan.
     */
    public TriggerDefinition toDefinition(UUID resolvedCalendarId, String storedSessionPolicy) {
        return new TriggerDefinition(name, processName, robotName, type, cron, intervalMinutes, enabled,
                priority, timezone, runtimeType, resolvedCalendarId, storedSessionPolicy, queueName, minNumberOfItems,
                itemsActivationThreshold, maxNumberOfPendingAndRunningJobsAllowed, checkIntervalSeconds,
                pendingTimeoutMinutes);
    }
}
