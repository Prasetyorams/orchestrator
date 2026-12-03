package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.model.RuntimeTypes;
import com.openorchestrator.service.StartJobOptionsService.MachineOption;
import com.openorchestrator.service.StartJobOptionsService.RobotOption;
import com.openorchestrator.service.StartJobOptionsService.StartOptions;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

/**
 * Kombinasi Start Job yang ditolak server — yang tidak akan pernah diambil
 * robot mana pun di folder itu — dan runtime mesin yang boleh disimpan.
 */
class StartJobOptionsTest {

    private final StartJobOptionsService service = new StartJobOptionsService(null, null, null, null);

    private static MachineOption machine(String name, String status, Map<String, Integer> runtimes) {
        return new MachineOption("id-" + name, name, "Standard", "ONLINE".equals(status), status, runtimes);
    }

    /**
     * Folder dengan mesin terdaftar: PC-01 (Production 1, online), VM-TEST (Testing 2, online),
     * PC-MATI (Production 1, offline), VM-RAWAT (Development 1, pemeliharaan), VM-NONAKTIF
     * (Development 1, dinonaktifkan); satu robot di PC-01 dan satu di VM-TEST.
     */
    private static StartOptions folder() {
        return new StartOptions(RuntimeTypes.ALL,
                List.of(machine("PC-01", "ONLINE", Map.of("Production", 1)),
                        machine("VM-TEST", "ONLINE", Map.of("Testing", 2)),
                        machine("PC-MATI", "OFFLINE", Map.of("Production", 1)),
                        machine("VM-RAWAT", "MAINTENANCE", Map.of("Development", 1)),
                        machine("VM-NONAKTIF", "DISABLED", Map.of("Development", 1))),
                List.of(new RobotOption("ROBOT-PC", "Attended", "AVAILABLE", "PC-01", "budi", "Budi", true),
                        new RobotOption("ROBOT-VM", "Unattended", "DISCONNECTED", "VM-TEST", null, null, false)));
    }

    @Test
    @DisplayName("tipe runtime yang tersedia: yang dimiliki mesin folder, urutan katalog — mesin pemeliharaan ikut, nonaktif tidak")
    void availableRuntimeTypes() {
        assertEquals(List.of("Production", "Testing", "Development"), folder().availableRuntimeTypes());

        StartOptions onlyDisabled = new StartOptions(RuntimeTypes.ALL,
                List.of(machine("VM-NONAKTIF", "DISABLED", Map.of("Development", 1))), List.of());
        assertEquals(List.of(), onlyDisabled.availableRuntimeTypes());
    }

    @Test
    @DisplayName("kombinasi yang cocok diterima")
    void validCombinations() {
        assertDoesNotThrow(() -> service.validate(folder(), "Production", null, null));
        assertDoesNotThrow(() -> service.validate(folder(), "Testing", "VM-TEST", null));
        assertDoesNotThrow(() -> service.validate(folder(), "Testing", "VM-TEST", "ROBOT-VM"));
        assertDoesNotThrow(() -> service.validate(folder(), "Production", null, "ROBOT-PC"));
    }

    @Test
    @DisplayName("runtime yang tidak dimiliki mesin mana pun di folder itu ditolak")
    void runtimeMissingInFolder() {
        StartOptions withoutDevelopment = new StartOptions(RuntimeTypes.ALL,
                List.of(machine("PC-01", "ONLINE", Map.of("Production", 1))), List.of());

        assertEquals("Tidak ada mesin di folder ini yang punya runtime Development. Tambahkan runtime itu ke mesin di folder ini.",
                message(() -> service.validate(withoutDevelopment, "Development", null, null)));
    }

    @Test
    @DisplayName("mesin yang tidak terdaftar di folder proses: 409 MACHINE_NOT_ASSIGNED_TO_FOLDER")
    void machineNotAssigned() {
        ApiException error = assertThrows(ApiException.class,
                () -> service.validate(folder(), "Production", "PC-99", null));

        assertEquals(HttpStatus.CONFLICT, error.status());
        assertEquals("MACHINE_NOT_ASSIGNED_TO_FOLDER", error.errorCode());
        assertEquals("Mesin 'PC-99' tidak terdaftar pada folder proses ini.", error.getMessage());
    }

    @Test
    @DisplayName("mesin terdaftar yang tidak online: 409 MACHINE_NOT_AVAILABLE dengan statusnya; Mesin mana pun tetap boleh")
    void machineNotAvailable() {
        for (String[] testCase : new String[][] {
                {"PC-MATI", "Production", "OFFLINE", "offline"},
                {"VM-RAWAT", "Development", "MAINTENANCE", "dalam pemeliharaan"},
                {"VM-NONAKTIF", "Development", "DISABLED", "dinonaktifkan"}}) {
            ApiException error = assertThrows(ApiException.class,
                    () -> service.validate(folder(), testCase[1], testCase[0], null));

            assertEquals(HttpStatus.CONFLICT, error.status());
            assertEquals("MACHINE_NOT_AVAILABLE", error.errorCode());
            assertEquals(testCase[2], error.state());
            assertEquals("Mesin '" + testCase[0] + "' sedang " + testCase[3]
                    + ", jadi tidak bisa dipilih. Pilih mesin yang online, atau Mesin mana pun.", error.getMessage());
        }

        assertDoesNotThrow(() -> service.validate(folder(), "Development", null, null));
    }

    @Test
    @DisplayName("mesin tanpa runtime yang diminta ditolak")
    void machineWithoutRuntime() {
        assertEquals("Mesin 'PC-01' tidak punya runtime Testing.",
                message(() -> service.validate(folder(), "Testing", "PC-01", null)));
    }

    @Test
    @DisplayName("robot di luar folder, di mesin lain, atau yang mesinnya tanpa runtime itu ditolak")
    void robotMismatch() {
        assertEquals("Robot 'ASING' tidak bisa menjalankan pekerjaan di folder ini.",
                message(() -> service.validate(folder(), "Production", null, "ASING")));
        assertEquals("Robot 'ROBOT-PC' tidak berada di mesin 'VM-TEST'.",
                message(() -> service.validate(folder(), "Testing", "VM-TEST", "ROBOT-PC")));
        assertEquals("Mesin robot 'ROBOT-VM' tidak punya runtime Production.",
                message(() -> service.validate(folder(), "Production", null, "ROBOT-VM")));
    }

    // -----------------------------------------------------------------
    // Runtime mesin (MachineService)
    // -----------------------------------------------------------------

    @Test
    @DisplayName("runtime mesin dibakukan ke urutan katalog; nol dibuang")
    void runtimesAreNormalized() {
        Map<String, Integer> requested = new LinkedHashMap<>();
        requested.put("testing", 1);
        requested.put("Development", 0);
        requested.put("PRODUCTION", 2);

        assertEquals(List.of(Map.entry("Production", 2), Map.entry("Testing", 1)),
                List.copyOf(MachineService.normalizeRuntimes(requested).entrySet()));
    }

    @Test
    @DisplayName("tipe runtime tak dikenal atau jumlah di luar 0–50 ditolak")
    void invalidRuntimes() {
        assertEquals("Tipe runtime tidak dikenal: 'Produksi'. Pilih Production, Testing, atau Development.",
                message(() -> MachineService.normalizeRuntimes(Map.of("Produksi", 1))));
        assertEquals("Jumlah runtime Testing harus 0 sampai 50.",
                message(() -> MachineService.normalizeRuntimes(Map.of("Testing", 51))));
        assertEquals("Jumlah runtime Production harus 0 sampai 50.",
                message(() -> MachineService.normalizeRuntimes(Map.of("Production", -1))));
    }

    private static String message(org.junit.jupiter.api.function.Executable action) {
        return assertThrows(ApiException.class, action).getMessage();
    }
}
