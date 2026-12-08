package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.request.RegisterLocalRunRequest;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Jalan lokal Open Assistant sebagai job (V39): pemicu → sumber, dan
 * permintaan yang ditolak sebelum menyentuh basis data. Alur dengan basis
 * data diuji lewat E2E.
 */
class LocalRunJobServiceTest {

    /** Tanpa repositori: semua kasus di sini harus ditolak sebelum basis data disentuh. */
    private final LocalRunJobService service = new LocalRunJobService(null, null, null, null, null);
    private final OpenOrchestratorPrincipal robotAccount =
            new OpenOrchestratorPrincipal(UUID.randomUUID(), UUID.randomUUID(), "robot1", "Robot");

    private static RegisterLocalRunRequest request(String... pairs) {
        Map<String, Object> body = new HashMap<>(Map.of("robot", "dina-PC01", "processName", "Laporan"));
        for (int i = 0; i < pairs.length; i += 2) body.put(pairs[i], pairs[i + 1]);
        return RegisterLocalRunRequest.fromBody(body);
    }

    private ApiException rejected(RegisterLocalRunRequest request) {
        ApiException e = assertThrows(ApiException.class, () -> service.register(robotAccount, request));
        assertEquals(HttpStatus.BAD_REQUEST, e.status());
        return e;
    }

    @Test
    @DisplayName("tanpa pemicu = Play (Assistant); manual dan local-schedule dalam berbagai tulisan")
    void triggerToSource() {
        assertEquals("Assistant", LocalRunJobService.sourceOf(null));
        assertEquals("Assistant", LocalRunJobService.sourceOf("manual"));
        assertEquals("Assistant", LocalRunJobService.sourceOf("Manual"));
        assertEquals("AssistantSchedule", LocalRunJobService.sourceOf("local-schedule"));
        assertEquals("AssistantSchedule", LocalRunJobService.sourceOf("Local_Schedule"));
        assertEquals("AssistantSchedule", LocalRunJobService.sourceOf("localSchedule"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"job", "cron", "dashboard"})
    @DisplayName("pemicu selain jalan lokal ditolak — job Orchestrator tidak didaftarkan lewat sini")
    void otherTriggersRejected(String trigger) {
        assertTrue(rejected(request("trigger", trigger)).getMessage().contains("manual atau local-schedule"));
    }

    @Test
    @DisplayName("robot dan processName wajib")
    void requiredFields() {
        rejected(RegisterLocalRunRequest.fromBody(Map.of("processName", "Laporan")));
        rejected(RegisterLocalRunRequest.fromBody(Map.of("robot", "dina-PC01")));
        rejected(RegisterLocalRunRequest.fromBody(Map.of("robot", "  ", "processName", "Laporan")));
        rejected(RegisterLocalRunRequest.fromBody(null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"ada spasi", "a/b", "<x>", "é"})
    @DisplayName("localRunId hanya huruf, angka, dan . : _ -")
    void localRunIdCharacters(String id) {
        rejected(request("localRunId", id));
    }

    @Test
    @DisplayName("localRunId paling panjang 64; GUID biasa diterima polanya")
    void localRunIdLength() {
        rejected(request("localRunId", "a".repeat(65)));
        assertTrue(LocalRunJobService.LOCAL_RUN_ID.matcher("3f2b8c1e-9d4a-4c7e-8a51-0b6e2f9c7d10").matches());
        assertTrue(LocalRunJobService.LOCAL_RUN_ID.matcher("a".repeat(64)).matches());
    }

    @Test
    @DisplayName("machineName dan packageVersion dibatasi 200 karakter")
    void lengths() {
        rejected(request("machineName", "m".repeat(201)));
        rejected(request("packageVersion", "1".repeat(201)));
    }
}
