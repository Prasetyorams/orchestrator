package id.jakforge.openorchestrator.service;

import java.util.UUID;

/** Kejadian yang membuat pemicu antrean (V25) dinilai sekarang, bukan menunggu pemeriksaan berkala. */
public final class QueueTriggerEvents {

    private QueueTriggerEvents() {
    }

    /** Butir baru masuk ke sebuah antrean. */
    public record ItemsAdded(UUID tenantId, String queueName) {
    }
}
