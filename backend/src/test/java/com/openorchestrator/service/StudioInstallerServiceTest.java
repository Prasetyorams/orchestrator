package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.response.StudioInstallerResponse;
import com.openorchestrator.repository.StudioInstallerRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.http.HttpStatus;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Tautan installer Open Studio (V37): simpan, hapus, dan URL yang ditolak. */
class StudioInstallerServiceTest {

    static class MemoryLinks extends StudioInstallerRepository {
        LinkRow row;
        int saves;

        MemoryLinks() {
            super(null);
        }

        @Override
        public Optional<LinkRow> find(UUID tenantId) {
            return Optional.ofNullable(row);
        }

        @Override
        public void save(UUID tenantId, String url, String updatedBy) {
            saves++;
            row = new LinkRow(url, Instant.parse("2026-12-08T05:00:00Z"), updatedBy);
        }
    }

    private final MemoryLinks links = new MemoryLinks();
    private final StudioInstallerService service = new StudioInstallerService(links);
    private final OpenOrchestratorPrincipal admin =
            new OpenOrchestratorPrincipal(UUID.randomUUID(), UUID.randomUUID(), "admin", "Administrator");

    private static Map<String, Object> body(Object url) {
        Map<String, Object> b = new HashMap<>();
        b.put("url", url);
        return b;
    }

    private ApiException rejected(Object url) {
        ApiException e = assertThrows(ApiException.class, () -> service.update(admin, body(url)));
        assertEquals(HttpStatus.BAD_REQUEST, e.status());
        assertEquals(0, links.saves, "URL yang ditolak tidak boleh tersimpan");
        return e;
    }

    @Test
    @DisplayName("belum pernah diisi: semua null")
    void empty() {
        StudioInstallerResponse r = service.get(admin);

        assertNull(r.url());
        assertNull(r.updatedAt());
        assertNull(r.updatedBy());
    }

    @Test
    @DisplayName("simpan https: tersimpan tanpa spasi di ujung, beserta siapa dan kapan")
    void savesHttps() {
        StudioInstallerResponse r =
                service.update(admin, body("  https://example.com/studio/releases/v1/OpenStudioSetup.exe "));

        assertEquals("https://example.com/studio/releases/v1/OpenStudioSetup.exe", r.url());
        assertEquals("admin", r.updatedBy());
        assertNotNull(r.updatedAt());
    }

    @Test
    @DisplayName("http intranet dengan port dan query diterima")
    void acceptsHttpIntranet() {
        assertEquals("http://files.local:8081/studio/OpenStudioSetup.exe?v=2",
                service.update(admin, body("http://files.local:8081/studio/OpenStudioSetup.exe?v=2")).url());
    }

    @ParameterizedTest
    @ValueSource(strings = {"", "   "})
    @DisplayName("kosong menghapus tautannya, tapi tetap mencatat siapa yang menghapus")
    void blankClears(String blank) {
        service.update(admin, body("https://example.com/OpenStudioSetup.exe"));

        StudioInstallerResponse r = service.update(admin, body(blank));

        assertNull(r.url());
        assertEquals("admin", r.updatedBy());
    }

    @Test
    @DisplayName("url null atau badan kosong juga menghapus")
    void nullClears() {
        service.update(admin, body("https://example.com/OpenStudioSetup.exe"));

        assertNull(service.update(admin, body(null)).url());
        service.update(admin, body("https://example.com/OpenStudioSetup.exe"));
        assertNull(service.update(admin, null).url());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "javascript:alert(1)",
            "JavaScript:alert(1)",
            "data:text/html,hai",
            "file:///C:/OpenStudioSetup.exe",
            "ftp://files.local/OpenStudioSetup.exe",
            "//files.local/OpenStudioSetup.exe",
            "OpenStudioSetup.exe",
            "\\\\server\\share\\OpenStudioSetup.exe",
            "https://",
            "https:///OpenStudioSetup.exe",
    })
    @DisplayName("hanya http/https dengan host yang diterima")
    void rejectsOtherSchemes(String url) {
        assertEquals(StudioInstallerService.INVALID_CODE, rejected(url).errorCode());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "https://user:rahasia@files.local/OpenStudioSetup.exe",
            "https://user@files.local/OpenStudioSetup.exe",
    })
    @DisplayName("nama pengguna/kata sandi di URL ditolak — tautannya terlihat semua pengguna")
    void rejectsCredentials(String url) {
        rejected(url);
    }

    @Test
    @DisplayName("spasi di tengah, baris baru, dan yang terlalu panjang ditolak")
    void rejectsWhitespaceAndLength() {
        rejected("https://files.local/Open Studio Setup.exe");
        rejected("https://files.local/a\nb");
        rejected("https://files.local/" + "a".repeat(StudioInstallerService.MAX_LENGTH));
    }

    @Test
    @DisplayName("bukan teks ditolak")
    void rejectsNonText() {
        rejected(42);
        rejected(Map.of("href", "https://files.local"));
    }
}
