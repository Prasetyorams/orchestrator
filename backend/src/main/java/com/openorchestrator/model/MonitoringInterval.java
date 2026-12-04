package com.openorchestrator.model;

import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.util.Arrays;
import java.util.Optional;

/**
 * Rentang yang bisa dipilih di halaman Pemantauan: "satu hari terakhir", dibagi
 * menjadi titik-titik grafik yang sama panjang.
 *
 * <p>Titiknya jatuh di jam yang bulat menurut zona tampilan, bukan 24 jam persis
 * ke belakang: grafik yang titiknya di 17.43 dan 18.43 tidak terbaca.
 */
public enum MonitoringInterval {
    HOUR("1h", Duration.ofMinutes(5), 12),
    DAY("1d", Duration.ofHours(1), 24),
    WEEK("7d", Duration.ofHours(6), 28),
    MONTH("30d", Duration.ofDays(1), 30);

    private final String apiName;
    private final Duration step;
    private final int points;

    MonitoringInterval(String apiName, Duration step, int points) {
        this.apiName = apiName;
        this.step = step;
        this.points = points;
    }

    /** @param from ikut dihitung; {@code until} tidak */
    public record Range(Instant from, Instant until, Duration step, int points) {

        public Instant pointStart(int index) {
            return from.plus(step.multipliedBy(index));
        }
    }

    /** Tanpa nama berarti satu hari; hasilnya kosong untuk nama yang tidak dikenal. */
    public static Optional<MonitoringInterval> parse(String text) {
        if (text == null || text.isBlank()) return Optional.of(DAY);

        return Arrays.stream(values()).filter(interval -> interval.apiName.equals(text.trim())).findFirst();
    }

    /** Rentang yang titik terakhirnya memuat {@code now}. */
    public Range endingAt(ZonedDateTime now) {
        Instant midnight = now.toLocalDate().atStartOfDay(now.getZone()).toInstant();
        long elapsedSteps = Duration.between(midnight, now.toInstant()).dividedBy(step);
        Instant until = midnight.plus(step.multipliedBy(elapsedSteps + 1));

        return new Range(until.minus(step.multipliedBy(points)), until, step, points);
    }
}
