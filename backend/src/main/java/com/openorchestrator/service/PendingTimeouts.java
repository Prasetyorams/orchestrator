package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.model.AgentErrorCodes;

/**
 * Batas waktu menunggu job (V40) — "Schedule ending of job execution" di Start
 * Job dan pemicu waktu.
 *
 * <p>Dihitung sejak job dibuat. Job yang masih PENDING saat batasnya habis tidak
 * diambil robot lagi dan ditandai FAULTED dengan kode
 * {@link AgentErrorCodes#PENDING_TIMEOUT}. Job yang sudah diambil robot tidak
 * terpengaruh: batas ini hanya untuk menunggu, bukan untuk berjalan.
 *
 * <p>{@code null} berarti tanpa batas waktu — bawaan, sama dengan sebelum V40.
 */
public final class PendingTimeouts {

    public static final int MIN_MINUTES = 1;
    /** 30 hari; sama dengan CHECK di V40. */
    public static final int MAX_MINUTES = 43_200;

    public static final String INVALID_CODE = "PENDING_TIMEOUT_INVALID";

    private PendingTimeouts() {
    }

    /**
     * @param minutes   yang diminta; null = tanpa batas waktu
     * @param malformed dikirim tetapi bukan bilangan bulat ("1.5", "satu jam")
     * @return menit yang disimpan, atau null
     */
    public static Integer validate(Integer minutes, boolean malformed) {
        if (malformed || (minutes != null && (minutes < MIN_MINUTES || minutes > MAX_MINUTES))) {
            throw ApiException.badRequest("Batas waktu menunggu harus bilangan bulat " + MIN_MINUTES + " sampai "
                    + MAX_MINUTES + " menit (30 hari), atau kosong untuk tanpa batas waktu.")
                    .withCode(INVALID_CODE);
        }
        return minutes;
    }

    /** "2 jam 30 menit", "45 menit", "1 hari" — untuk keterangan job dan log. */
    public static String describe(int minutes) {
        int days = minutes / 1440;
        int hours = minutes % 1440 / 60;
        int rest = minutes % 60;

        StringBuilder text = new StringBuilder();
        if (days > 0) text.append(days).append(" hari");
        if (hours > 0) text.append(text.isEmpty() ? "" : " ").append(hours).append(" jam");
        if (rest > 0) text.append(text.isEmpty() ? "" : " ").append(rest).append(" menit");
        return text.toString();
    }
}
