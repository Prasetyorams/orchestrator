package id.jakforge.openorchestrator.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;

class QueueTriggerServiceTest {

    @Test
    @DisplayName("rumus UiPath: contoh dari issue #17 (min 3, ambang 2, maks 4)")
    void formulaFromIssue17() {
        assertEquals(0, QueueTriggerService.jobsToStart(2, 0, 3, 2, 4), "di bawah minimum");
        assertEquals(1, QueueTriggerService.jobsToStart(3, 0, 3, 2, 4));
        assertEquals(3, QueueTriggerService.jobsToStart(7, 0, 3, 2, 4));
        assertEquals(1, QueueTriggerService.jobsToStart(7, 2, 3, 2, 4));
        assertEquals(3, QueueTriggerService.jobsToStart(50, 1, 3, 2, 4));
    }

    @Test
    @DisplayName("bawaan 1/1/1: satu job selama ada butir dan belum ada job aktif; job aktif berlebih tidak negatif")
    void defaults() {
        assertEquals(0, QueueTriggerService.jobsToStart(0, 0, 1, 1, 1));
        assertEquals(1, QueueTriggerService.jobsToStart(10, 0, 1, 1, 1));
        assertEquals(0, QueueTriggerService.jobsToStart(10, 1, 1, 1, 1));
        assertEquals(0, QueueTriggerService.jobsToStart(10, 5, 1, 1, 2));
    }
}
