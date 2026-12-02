package id.jakforge.openorchestrator.service;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

import java.util.UUID;

/**
 * Menilai pemicu antrean sesudah butirnya benar-benar tersimpan (V25).
 *
 * <p>Bean tersendiri, bukan metode di {@link QueueTriggerService}: panggilan
 * dari kelasnya sendiri melewati proxy dan transaksinya tidak berlaku.
 * Kegagalan di sini tidak boleh menggagalkan penambahan butirnya — yang
 * terlewat diambil pemeriksaan berkala.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class QueueTriggerListener {

    private final QueueTriggerService queueTriggerService;

    @TransactionalEventListener(fallbackExecution = true)
    public void onItemsAdded(QueueTriggerEvents.ItemsAdded event) {
        try {
            for (UUID triggerId : queueTriggerService.findTriggersOf(event.tenantId(), event.queueName())) {
                queueTriggerService.evaluate(triggerId);
            }
        } catch (Exception e) {
            log.error("Pemicu antrean untuk {} gagal dinilai; dicoba lagi di pemeriksaan berkala.", event.queueName(), e);
        }
    }
}
