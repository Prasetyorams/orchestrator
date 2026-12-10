package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Batas waktu menunggu job (V40): "Schedule ending of job execution". */
class PendingTimeoutsTest {

    @Test
    @DisplayName("kosong = tanpa batas waktu; 1 menit sampai 30 hari diterima apa adanya")
    void acceptedValues() {
        assertNull(PendingTimeouts.validate(null, false));
        assertEquals(1, PendingTimeouts.validate(1, false));
        assertEquals(90, PendingTimeouts.validate(90, false));
        assertEquals(43_200, PendingTimeouts.validate(43_200, false));
    }

    @Test
    @DisplayName("nol, negatif, lebih dari 30 hari, dan isian bukan bilangan bulat ditolak 400")
    void rejectedValues() {
        for (Integer minutes : new Integer[] {0, -5, 43_201}) {
            ApiException error = assertThrows(ApiException.class, () -> PendingTimeouts.validate(minutes, false));
            assertEquals(HttpStatus.BAD_REQUEST, error.status());
            assertEquals(PendingTimeouts.INVALID_CODE, error.errorCode());
        }

        ApiException malformed = assertThrows(ApiException.class, () -> PendingTimeouts.validate(null, true));
        assertEquals(PendingTimeouts.INVALID_CODE, malformed.errorCode());
    }

    @Test
    @DisplayName("durasi ditulis dalam hari, jam, dan menit tanpa bagian nol")
    void describe() {
        assertEquals("45 menit", PendingTimeouts.describe(45));
        assertEquals("1 jam", PendingTimeouts.describe(60));
        assertEquals("2 jam 30 menit", PendingTimeouts.describe(150));
        assertEquals("1 hari", PendingTimeouts.describe(1440));
        assertEquals("1 hari 1 jam 1 menit", PendingTimeouts.describe(1501));
        assertEquals("30 hari", PendingTimeouts.describe(43_200));
    }
}
