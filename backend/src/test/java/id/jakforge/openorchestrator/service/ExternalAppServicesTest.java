package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.repository.ExternalAppRepository;
import id.jakforge.openorchestrator.security.ClientSecrets;
import id.jakforge.openorchestrator.security.ExternalScopes;
import id.jakforge.openorchestrator.security.ExternalTokenService;
import id.jakforge.openorchestrator.security.RateLimiter;
import id.jakforge.openorchestrator.support.AdjustableClock;
import id.jakforge.openorchestrator.support.RecordingDatabase;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Aplikasi eksternal (V27): endpoint token, argumen proses, dan bentuk job di API eksternal. */
class ExternalAppServicesTest {

    private static final String SECRET = ClientSecrets.newSecret();
    private static final String HASH = ClientSecrets.hash(SECRET);

    // Jam sekarang: token yang terbit dibaca lagi dengan jam sungguhan oleh parser JWT.
    private final AdjustableClock clock = new AdjustableClock(Instant.now(), ZoneOffset.UTC);
    private final ExternalTokenService tokens = new ExternalTokenService(
            id.jakforge.openorchestrator.support.TestProperties.defaults());

    /** Repositori palsu: kredensial diatur uji, audit dikumpulkan. */
    private static final class FakeApps extends ExternalAppRepository {
        final Map<String, Credentials> byClient = new HashMap<>();
        final List<String> audit = new ArrayList<>();
        int tokensIssued;

        FakeApps() {
            super(new RecordingDatabase());
        }

        @Override
        public Optional<Credentials> findCredentials(String clientId) {
            return Optional.ofNullable(byClient.get(clientId));
        }

        @Override
        public void recordTokenIssued(UUID appId) {
            tokensIssued++;
        }

        @Override
        public void insertAudit(UUID tenantId, UUID appId, String appName, String action, String detail,
                                Integer httpStatus, String correlationId, String errorCode, String resourceId) {
            audit.add(action + "|" + httpStatus + "|" + errorCode + "|" + detail);
        }
    }

    private FakeApps apps(String status, Instant secretExpiresAt) {
        FakeApps apps = new FakeApps();
        apps.byClient.put("oo_app_uji", new ExternalAppRepository.Credentials(UUID.randomUUID(), UUID.randomUUID(),
                "External Scheduler", HASH, status, 900, 1, secretExpiresAt,
                Set.of("OR.Jobs", ExternalScopes.EXECUTION_READ)));
        return apps;
    }

    private OAuthTokenService service(FakeApps apps) {
        return new OAuthTokenService(apps, tokens, new RateLimiter(clock), clock);
    }

    @Test
    @DisplayName("token: berhasil dengan scope diminta; respons OAuth; audit tanpa secret")
    void issuesToken() {
        FakeApps apps = apps("Active", null);
        OAuthTokenService.Result result = service(apps).issue("client_credentials", "oo_app_uji", SECRET,
                "OR.Jobs.Write OR.Execution.Read OR.Jobs.Read", "10.0.0.1", "kor-1");

        assertEquals(HttpStatus.OK, result.status());
        assertEquals("Bearer", result.body().get("token_type"));
        assertEquals(900, result.body().get("expires_in"));
        assertEquals("OR.Execution.Read OR.Jobs.Read OR.Jobs.Write", result.body().get("scope"));
        assertEquals(Set.of("OR.Jobs.Write", "OR.Jobs.Read", "OR.Execution.Read"),
                tokens.parse((String) result.body().get("access_token")).scopes());
        assertEquals(1, apps.tokensIssued);
        assertEquals(List.of("Token diterbitkan|200|null|POST /api/oauth/token"), apps.audit);
        assertFalse(apps.audit.toString().contains(SECRET));

        // Tanpa scope: semua scope aplikasi.
        assertEquals(HttpStatus.OK, service(apps).issue("client_credentials", "oo_app_uji", SECRET, null, "10.0.0.1", "k")
                .status());
    }

    @Test
    @DisplayName("token: grant salah, client tak dikenal, secret salah, nonaktif, secret kedaluwarsa, scope tak diberikan")
    void rejectsToken() {
        assertEquals("unsupported_grant_type", service(apps("Active", null))
                .issue("password", "oo_app_uji", SECRET, null, "ip", "k").body().get("error"));
        assertEquals("invalid_request", service(apps("Active", null))
                .issue(null, "oo_app_uji", SECRET, null, "ip", "k").body().get("error"));

        OAuthTokenService.Result unknown = service(apps("Active", null)).issue("client_credentials", "oo_app_lain", SECRET,
                null, "ip", "k");
        assertEquals(HttpStatus.UNAUTHORIZED, unknown.status());
        assertEquals("invalid_client", unknown.body().get("error"));

        FakeApps wrong = apps("Active", null);
        assertEquals(HttpStatus.UNAUTHORIZED, service(wrong).issue("client_credentials", "oo_app_uji", SECRET + "x", null,
                "ip", "k").status());
        assertEquals(List.of("Token ditolak|401|invalid_client|POST /api/oauth/token"), wrong.audit);

        FakeApps inactive = apps("Inactive", null);
        assertEquals("invalid_client", service(inactive).issue("client_credentials", "oo_app_uji", SECRET, null, "ip", "k")
                .body().get("error"));
        assertTrue(inactive.audit.getFirst().contains("app_inactive"));

        assertEquals("invalid_client", service(apps("Active", clock.instant().minusSeconds(1)))
                .issue("client_credentials", "oo_app_uji", SECRET, null, "ip", "k").body().get("error"));

        assertEquals("invalid_scope", service(apps("Active", null))
                .issue("client_credentials", "oo_app_uji", SECRET, "OR.Queues.Read", "ip", "k").body().get("error"));
        assertEquals("invalid_scope", service(apps("Active", null))
                .issue("client_credentials", "oo_app_uji", SECRET, "OR.Execution", "ip", "k").body().get("error"),
                "OR.Execution.Read tidak mencakup OR.Execution");
        assertEquals(HttpStatus.OK, service(apps("Active", null))
                .issue("client_credentials", "oo_app_uji", SECRET, "jobs:create", "ip", "k").status(), "nama V27 masih diterima");
        assertEquals("invalid_scope", service(apps("Active", null))
                .issue("client_credentials", "oo_app_uji", SECRET, "admin:all", "ip", "k").body().get("error"));
    }

    @Test
    @DisplayName("brute force: 5 secret salah mengunci client; IP yang terlalu rapat dibatasi")
    void rateLimitsToken() {
        FakeApps apps = apps("Active", null);
        OAuthTokenService service = service(apps);

        for (int i = 0; i < OAuthTokenService.FAILURES_BEFORE_LOCK; i++) {
            assertEquals(HttpStatus.UNAUTHORIZED, service.issue("client_credentials", "oo_app_uji", "salah", null,
                    "ip-" + i, "k").status());
        }
        OAuthTokenService.Result locked = service.issue("client_credentials", "oo_app_uji", SECRET, null, "ip-x", "k");
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, locked.status(), "secret benar pun ditolak selama terkunci");

        clock.advance(OAuthTokenService.FAILURE_WINDOW.plusSeconds(1));
        assertEquals(HttpStatus.OK, service.issue("client_credentials", "oo_app_uji", SECRET, null, "ip-y", "k").status());

        OAuthTokenService fresh = service(apps("Active", null));
        HttpStatus last = HttpStatus.OK;
        for (int i = 0; i <= OAuthTokenService.REQUESTS_PER_IP_PER_MINUTE; i++) {
            last = fresh.issue("password", "x", "y", null, "1.2.3.4", "k").status();
        }
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, last);
    }

    // ------------------------------------------------------------- argumen proses

    private static final String XAML = """
            <Activity x:Class="Main" xmlns="http://schemas.microsoft.com/netfx/2009/xaml/activities"
                      xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml" xmlns:s="clr-namespace:System;assembly=mscorlib">
              <x:Members>
                <x:Property Name="ReferenceDate" Type="InArgument(x:String)" />
                <x:Property Name="Jumlah" Type="InArgument(x:Int32)" />
                <x:Property Name="Tanggal" Type="InArgument(s:DateTime)" />
                <x:Property Name="Aktif" Type="InOutArgument(x:Boolean)" />
                <x:Property Name="Hasil" Type="OutArgument(x:String)" />
              </x:Members>
              <Sequence />
            </Activity>""";

    @Test
    @DisplayName("argumen titik masuk dibaca dari XAML; masukan dicek nama, arah, dan tipe sederhana")
    void processArguments() throws Exception {
        List<ProcessArguments.Argument> schema = ProcessArguments.parse(
                new ByteArrayInputStream(XAML.getBytes(StandardCharsets.UTF_8)));
        assertEquals(5, schema.size());
        assertEquals(new ProcessArguments.Argument("Hasil", "Out", "x:String"), schema.getLast());

        Map<String, Object> ok = new LinkedHashMap<>();
        ok.put("ReferenceDate", "2026-12-01");
        ok.put("Jumlah", 3);
        ok.put("Tanggal", "2026-12-01T08:00:00");
        ok.put("Aktif", true);
        assertTrue(ProcessArguments.validate(schema, ok).isEmpty(), ProcessArguments.validate(schema, ok).toString());

        Map<String, Object> bad = new LinkedHashMap<>();
        bad.put("SourceSystem", "x");
        bad.put("Hasil", "y");
        bad.put("Jumlah", 1.5);
        bad.put("Tanggal", "besok");
        bad.put("Aktif", "ya");
        assertEquals(5, ProcessArguments.validate(schema, bad).size(), ProcessArguments.validate(schema, bad).toString());

        assertNull(ProcessArguments.read("bukan zip".getBytes(StandardCharsets.UTF_8), "Main.xaml"),
                "paket yang tidak terbaca: pemeriksaan dilewati, bukan galat");
    }

    // ------------------------------------------------------------- bentuk job

    @Test
    @DisplayName("status job dari keadaan Orchestrator apa adanya; ringkasan galat tanpa pesan workflow")
    void jobView() {
        assertEquals("Pending", ExternalJobService.statusOf("ASSIGNED"));
        assertEquals("Pending", ExternalJobService.statusOf("PREPARING_SESSION"));
        assertEquals("Running", ExternalJobService.statusOf("RUNNING"));
        assertEquals("Stopped", ExternalJobService.statusOf("STOPPED"));

        Map<String, Object> row = new HashMap<>();
        row.put("id", "j1");
        row.put("state", "FAULTED");
        row.put("errorCode", "LibraryNotFound");
        Map<String, Object> view = ExternalJobService.jobView(row);

        assertEquals("Faulted", view.get("status"));
        assertEquals(true, view.get("terminal"));
        assertEquals(Map.of("code", "LibraryNotFound", "summary", "Job gagal. Rinciannya ada di Open Orchestrator."),
                view.get("error"));

        row.put("state", "PENDING");
        assertEquals(false, ExternalJobService.jobView(row).get("terminal"));
        assertNull(ExternalJobService.jobView(row).get("error"));
        assertEquals(List.of("Faulted", "Pending", "Running", "Stopped", "Stopping", "Successful"),
                ExternalJobService.statuses());
    }

    // ------------------------------------------------------------- sasaran robot/mesin

    private static final String R1 = "11111111-1111-1111-1111-111111111111";
    private static final String R2 = "22222222-2222-2222-2222-222222222222";
    private static final String M1 = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
    private static final String M2 = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
    private static final List<Map<String, Object>> TARGETS = List.of(
            Map.of("robotId", R1, "robotName", "Bot-1", "machineId", M1, "machineName", "VM-1"),
            Map.of("robotId", R2, "robotName", "Bot-2", "machineId", M2, "machineName", "VM-2"));

    private static ExternalJobService.Target target(Object... pairs) {
        Map<String, Object> body = new HashMap<>();
        for (int i = 0; i < pairs.length; i += 2) body.put((String) pairs[i], pairs[i + 1]);
        return ExternalJobService.Target.of(body);
    }

    private static String errorCode(Runnable action) {
        try {
            action.run();
        } catch (id.jakforge.openorchestrator.common.ApiException e) {
            return e.status().value() + " " + e.errorCode();
        }
        return "tidak gagal";
    }

    @Test
    @DisplayName("robot/mesin pilihan: lewat id atau nama; kosong = robot Unattended mana pun")
    void targetResolve() {
        assertNull(target().resolve(TARGETS), "tanpa pilihan: robot mana pun");
        assertEquals(Map.of(), target().fields(), "tanpa pilihan: cap Idempotency-Key sama dengan sebelumnya");

        assertEquals("Bot-2", target("robotId", R2).resolve(TARGETS).get("robotName"));
        assertEquals("Bot-2", target("robotName", "bot-2").resolve(TARGETS).get("robotName"), "nama tanpa beda huruf besar");
        assertEquals("VM-1", target("machineName", "VM-1").resolve(TARGETS).get("machineName"));
        assertEquals("VM-2", target("machineId", M2, "robotName", "Bot-2").resolve(TARGETS).get("machineName"));
        assertEquals(Map.of("machineId", M2, "robotName", "Bot-2"), target("machineId", M2, "robotName", " Bot-2 ").fields());
        assertTrue(target("robotId", "  ", "machineName", "").robotless() && target("machineName", "").machineless(),
                "teks kosong = tidak dipilih");

        assertEquals("409 RobotNotInFolder", errorCode(() -> target("robotName", "Lain").resolve(TARGETS)));
        assertEquals("409 MachineNotInFolder", errorCode(() -> target("machineId", R1).resolve(TARGETS)));
        assertEquals("400 RobotMachineMismatch", errorCode(() -> target("robotId", R1, "machineName", "VM-2").resolve(TARGETS)));
        assertEquals("400 InvalidRequest", errorCode(() -> target("robotId", "bukan-uuid")));
        assertEquals("400 InvalidRequest", errorCode(() -> target("robotId", R1, "robotName", "Bot-1")));
        assertEquals("400 InvalidRequest", errorCode(() -> target("machineName", 5)));
    }
}
