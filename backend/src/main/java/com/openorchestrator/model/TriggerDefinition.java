package com.openorchestrator.model;

import java.util.UUID;

/**
 * Isi sebuah pemicu yang disimpan: apa yang dijalankan, kapan, dan dengan apa.
 *
 * <p>Satu record, bukan sepuluh parameter lepas: menyimpan dan memperbarui
 * pemicu menulis kolom yang sama, dan urutan sepuluh argumen bertipe untai
 * adalah tempat paling mudah untuk salah pasang tanpa ketahuan pengompilasi.
 *
 * @param calendarId kalender hari non-kerja (V16); null berarti tanpa kalender
 * @param sessionPolicy kebijakan sesi sesudah job (V23): Logoff, KeepLoggedIn, atau null = ikut robot
 * @param queueName  antrean yang dipantau pemicu jenis Queue (V25); null untuk pemicu waktu. Tiga angka
 *                   berikutnya dan selang pemeriksaannya juga hanya untuk pemicu antrean.
 * @param pendingTimeoutMinutes batas waktu menunggu job yang dibuatnya (V40); null = tanpa batas waktu.
 *                   Hanya pemicu waktu.
 */
public record TriggerDefinition(
        String name,
        String processName,
        String robotName,
        String type,
        String cron,
        int intervalMinutes,
        boolean enabled,
        String priority,
        String timezone,
        String runtimeType,
        UUID calendarId,
        String sessionPolicy,
        String queueName,
        Integer minNumberOfItems,
        Integer itemsActivationThreshold,
        Integer maxNumberOfPendingAndRunningJobsAllowed,
        Integer checkIntervalSeconds,
        Integer pendingTimeoutMinutes) {

    public static final String QUEUE_TYPE = "Queue";

    public boolean isQueue() {
        return QUEUE_TYPE.equals(type);
    }
}
