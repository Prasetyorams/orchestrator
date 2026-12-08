package com.openorchestrator.security;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.service.AgentAccessService;
import com.openorchestrator.service.AssistantSignInService;
import com.openorchestrator.service.DashboardSessionService;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpMethod;
import org.springframework.lang.NonNull;
import org.springframework.stereotype.Component;
import org.springframework.web.method.HandlerMethod;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.springframework.http.HttpMethod.DELETE;
import static org.springframework.http.HttpMethod.GET;
import static org.springframework.http.HttpMethod.POST;
import static org.springframework.http.HttpMethod.PUT;

/**
 * Memeriksa izin peran untuk SETIAP endpoint /api, sebelum controllernya
 * berjalan.
 *
 * <p>Satu tabel untuk semuanya, bukan satu baris "periksa izin" di setiap
 * controller: baris seperti itu pasti terlupa pada endpoint berikutnya, dan
 * yang terlupa terbuka untuk siapa pun yang sudah masuk. Tabelnya juga yang
 * dibaca orang yang ingin tahu "peran Robot butuh izin apa saja".
 *
 * <p>Endpoint yang TIDAK ada di tabel DITOLAK, bukan dibiarkan terbuka. Uji
 * {@code PermissionInterceptorTest} memastikan setiap endpoint punya barisnya,
 * jadi endpoint baru yang lupa didaftarkan ketahuan saat uji, bukan saat
 * seseorang yang tidak berhak ternyata bisa memanggilnya.
 *
 * <p>Endpoint "simpan" yang membuat atau mengubah (POST /api/assets, ...)
 * cukup meminta salah satunya di sini; layanannya yang memutuskan mana yang
 * benar-benar diperlukan, sesudah tahu apakah namanya sudah ada (lihat
 * {@link PermissionChecker#requireSave}).
 *
 * <p>Token Robot Agent hanya berlaku di endpoint {@link Access#AGENT}, ditambah
 * unduhan paket yang sedang dijalankan robotnya. Token executor diperlakukan
 * seperti peran robot yang sempit, dan berhenti berlaku begitu job-nya selesai.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class PermissionInterceptor implements HandlerInterceptor {

    /** Siapa yang boleh memanggil sebuah endpoint. */
    enum Access {
        /** Tanpa token sama sekali. */
        PUBLIC,
        /** Siapa pun yang sudah masuk; isinya disaring layanannya. */
        AUTHENTICATED,
        /** Peran yang punya SALAH SATU izin di {@code anyOfPermissions}. */
        PERMISSION,
        /** Hanya Robot Agent, dengan token dari machine key. */
        AGENT,
        /**
         * Hanya aplikasi eksternal (V27), dengan access token OAuth-nya dan scope
         * {@code anyOfPermissions[0]}. Token pengguna tidak berlaku di sini.
         */
        EXTERNAL
    }

    record PermissionRule(HttpMethod method, String pathPattern, Access access, List<String> anyOfPermissions) {
    }

    private static PermissionRule open(HttpMethod method, String pathPattern) {
        return new PermissionRule(method, pathPattern, Access.PUBLIC, List.of());
    }

    private static PermissionRule signedIn(HttpMethod method, String pathPattern) {
        return new PermissionRule(method, pathPattern, Access.AUTHENTICATED, List.of());
    }

    private static PermissionRule requires(HttpMethod method, String pathPattern, String... anyOfPermissions) {
        return new PermissionRule(method, pathPattern, Access.PERMISSION, List.of(anyOfPermissions));
    }

    private static PermissionRule external(HttpMethod method, String pathPattern, String scope) {
        return new PermissionRule(method, pathPattern, Access.EXTERNAL, List.of(scope));
    }

    private static PermissionRule agent(HttpMethod method, String pathPattern) {
        return new PermissionRule(method, pathPattern, Access.AGENT, List.of());
    }

    /** Endpoint di luar /api/agent yang boleh dipanggil token agent: unduhan paket dan library job-nya. */
    static final String PACKAGE_CONTENT_PATH = "/api/packages/{name}/{version}/content";
    static final String LIBRARY_CONTENT_PATH = "/api/libraries/{name}/{version}/content";

    /**
     * Daftar folder: satu-satunya endpoint "siapa pun yang sudah masuk" yang juga
     * dipanggil job — activity yang menyebut folder mencari id-nya di sini.
     */
    static final PermissionRule FOLDER_LIST = signedIn(GET, "/api/folders");

    /**
     * V34: yang masih boleh dipanggil pengguna yang wajib mengganti sandinya —
     * membaca profilnya sendiri, mengganti sandi, keluar, dan sesi dasbornya.
     */
    static final Set<PermissionRule> ALLOWED_BEFORE_PASSWORD_CHANGE = Set.of(
            signedIn(GET, "/api/auth/me"),
            signedIn(POST, "/api/auth/password"),
            signedIn(POST, "/api/auth/logout"),
            signedIn(GET, "/api/auth/session"),
            signedIn(POST, "/api/auth/session/activity"));

    public static final String PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";
    static final String PASSWORD_CHANGE_REQUIRED_MESSAGE =
            "Ganti kata sandi Anda dulu sebelum memakai Open Orchestrator.";

    static final List<PermissionRule> RULES = List.of(
            // --- sesi dan profil ---
            open(GET, "/api/health"),
            open(POST, "/api/auth/login"),
            open(POST, "/api/auth/login/ad"),
            open(GET, "/api/auth/methods"),
            signedIn(GET, "/api/auth/me"),
            signedIn(PUT, "/api/auth/me"),
            signedIn(POST, "/api/auth/password"),
            signedIn(POST, "/api/auth/logout"),
            signedIn(GET, "/api/auth/session"),
            signedIn(POST, "/api/auth/session/activity"),

            // --- Open Assistant masuk lewat dasbor (ROBOT-API.md bagian 5) ---
            //
            // Menyetujui sambungan berarti menjalankan robot attended atas nama
            // orang itu, jadi butuh izin denyut robot. Penukaran dan pembaruan
            // token dibuktikan oleh kode + code_verifier atau refresh token.
            requires(POST, "/api/auth/assistant/code", "robots.update"),
            open(POST, "/api/auth/assistant/token"),
            open(POST, "/api/auth/assistant/refresh"),
            open(POST, "/api/auth/assistant/logout"),
            signedIn(GET, "/api/auth/assistant/sessions"),
            signedIn(DELETE, "/api/auth/assistant/sessions/{id}"),

            // --- beranda dan pencarian: isinya sudah disaring folder dan izin ---
            signedIn(GET, "/api/dashboard"),
            signedIn(GET, "/api/dashboard/history"),
            signedIn(GET, "/api/search"),

            // --- pemantauan folder; foldernya diperiksa MonitoringService ---
            requires(GET, "/api/monitoring/overview", "jobs.read"),
            requires(GET, "/api/monitoring/machines", "robots.read"),
            requires(GET, "/api/monitoring/processes", "jobs.read"),
            requires(GET, "/api/monitoring/queues", "queues.read"),
            requires(GET, "/api/monitoring/queue-sla", "queues.read"),

            // --- folder ---
            FOLDER_LIST,
            requires(GET, "/api/folders/manage", "folders.read"),
            requires(POST, "/api/folders", "folders.create"),
            signedIn(POST, "/api/folders/personal"),
            requires(PUT, "/api/folders/{id}", "folders.update"),
            requires(DELETE, "/api/folders/{id}", "folders.delete"),
            signedIn(GET, "/api/folders/{id}/members"),
            requires(POST, "/api/folders/{id}/users", "folders.update"),
            requires(DELETE, "/api/folders/{id}/users/{username}", "folders.update"),
            // Robot Folder Saya diatur pemiliknya sendiri; FolderService yang memutuskan.
            signedIn(POST, "/api/folders/{id}/robots"),
            signedIn(DELETE, "/api/folders/{id}/robots/{name}"),
            // Mesin folder (V12): melihat = boleh membuka foldernya; mendaftarkan dan
            // mengeluarkan = pengelola folder, atau pemilik Folder Saya untuk mesin
            // robotnya sendiri. FolderMachineService yang memutuskan.
            signedIn(GET, "/api/folders/{id}/machines"),
            signedIn(GET, "/api/folders/{id}/available-machines"),
            signedIn(POST, "/api/folders/{id}/machines"),
            signedIn(POST, "/api/folders/{id}/machines/bulk"),
            signedIn(DELETE, "/api/folders/{id}/machines/{machineId}"),

            // --- proses dan paket ---
            requires(GET, "/api/processes", "processes.read"),
            // Mesin yang bisa dipilih Start Job: siapa pun yang boleh menjalankan job.
            requires(GET, "/api/processes/{id}/available-machines", "jobs.create"),
            requires(POST, "/api/processes", "processes.create", "processes.update"),
            requires(PUT, "/api/processes/{name}/folder", "processes.update"),
            requires(DELETE, "/api/processes/{name}", "processes.delete"),
            requires(GET, "/api/packages", "packages.read"),
            requires(POST, "/api/packages", "packages.create", "packages.update"),
            requires(POST, "/api/packages/upload", "packages.create"),
            requires(GET, PACKAGE_CONTENT_PATH, "packages.read"),
            requires(DELETE, "/api/packages/{name}/{version}", "packages.delete"),

            // --- feed library (V20): izinnya izin paket — library juga kode yang dijalankan robot ---
            requires(GET, "/api/libraries", "packages.read"),
            requires(POST, "/api/libraries", "packages.create"),
            requires(GET, LIBRARY_CONTENT_PATH, "packages.read"),
            requires(DELETE, "/api/libraries/{name}/{version}", "packages.delete"),

            // --- pekerjaan: mengambil dan melaporkan pekerjaan adalah tugas robot ---
            requires(GET, "/api/jobs", "jobs.read"),
            requires(GET, "/api/jobs/next", "jobs.update"),
            // Pilihan Start Job: siapa pun yang boleh menjalankan job boleh tahu ke mana ia bisa pergi.
            requires(GET, "/api/jobs/start-options", "jobs.create"),
            requires(GET, "/api/jobs/{id}", "jobs.read"),
            requires(POST, "/api/jobs", "jobs.create"),
            // Jalan lokal Open Assistant sebagai job (V39): izin yang sama dengan klaim dan laporan v1.
            requires(POST, "/api/jobs/local", "jobs.update"),
            requires(POST, "/api/jobs/{id}/state", "jobs.update"),
            requires(POST, "/api/jobs/{id}/stop", "jobs.update"),
            requires(POST, "/api/jobs/{id}/kill", "jobs.update"),
            requires(POST, "/api/jobs/{id}/pause", "jobs.update"),
            requires(POST, "/api/jobs/{id}/resume", "jobs.update"),
            // Jalankan ulang membuat job baru, jadi izinnya sama dengan membuat job.
            requires(POST, "/api/jobs/{id}/restart", "jobs.create"),
            requires(DELETE, "/api/jobs/{id}", "jobs.delete"),
            requires(GET, "/api/jobs/{id}/attachments", "jobs.read"),
            requires(GET, "/api/jobs/{id}/attachments/{attachmentId}/content", "jobs.read"),

            // --- pemicu ---
            requires(GET, "/api/triggers", "triggers.read"),
            requires(POST, "/api/triggers", "triggers.create", "triggers.update"),
            requires(POST, "/api/triggers/{name}/toggle", "triggers.update"),
            requires(DELETE, "/api/triggers/{name}", "triggers.delete"),

            // --- kalender hari non-kerja (V16): penyunting pemicu boleh membacanya untuk memilih ---
            requires(GET, "/api/calendars", "calendars.read", "triggers.read"),
            requires(GET, "/api/calendars/{id}", "calendars.read", "triggers.read"),
            requires(POST, "/api/calendars", "calendars.create"),
            requires(PUT, "/api/calendars/{id}", "calendars.update"),
            requires(DELETE, "/api/calendars/{id}", "calendars.delete"),

            // --- antrean: menambah, mengambil, dan melaporkan butir mengubah isi antreannya ---
            requires(GET, "/api/queues", "queues.read"),
            requires(POST, "/api/queues", "queues.create"),
            requires(PUT, "/api/queues/{name}/folder", "queues.update"),
            requires(PUT, "/api/queues/{name}/sla", "queues.update"),
            requires(DELETE, "/api/queues/{name}", "queues.delete"),
            requires(GET, "/api/queues/{name}/items", "queues.read"),
            requires(POST, "/api/queues/{name}/items", "queues.update"),
            requires(POST, "/api/queues/{name}/next", "queues.update"),
            requires(POST, "/api/queues/items/{id}/result", "queues.update"),
            // Robot (executor, Open Assistant) cukup queues.update, hanya untuk butir NEW;
            // pengguna tetap butuh queues.delete. QueueService yang memutuskan.
            requires(DELETE, "/api/queues/items/{id}", "queues.delete", "queues.update"),

            // --- aset, termasuk kredensial ---
            requires(GET, "/api/assets", "assets.read"),
            requires(POST, "/api/assets", "assets.create", "assets.update"),
            requires(PUT, "/api/assets/{name}/folder", "assets.update"),
            requires(GET, "/api/assets/{name}/value", "assets.read"),
            requires(DELETE, "/api/assets/{name}", "assets.delete"),
            requires(GET, "/api/credentials", "assets.read"),
            requires(POST, "/api/credentials", "assets.create", "assets.update"),
            requires(GET, "/api/credentials/{name}/value", "assets.read"),
            requires(DELETE, "/api/credentials/{name}", "assets.delete"),

            // --- ember penyimpanan ---
            // NONAKTIF-SEMENTARA (ember): BucketController dimatikan; buka komentar bersamanya.
            // requires(GET, "/api/buckets", "buckets.read"),
            // requires(POST, "/api/buckets", "buckets.create"),
            // requires(PUT, "/api/buckets/{name}/folder", "buckets.update"),
            // requires(DELETE, "/api/buckets/{name}", "buckets.delete"),
            // requires(GET, "/api/buckets/{name}/files", "buckets.read"),
            // requires(POST, "/api/buckets/{name}/files", "buckets.update"),
            // requires(GET, "/api/buckets/{name}/files/{id}/content", "buckets.read"),
            // requires(DELETE, "/api/buckets/{name}/files/{id}", "buckets.delete"),

            // --- robot, mesin, lingkungan ---
            //
            // robots.update adalah izin DENYUT robot v1 — peran Robot memegangnya.
            // Karena itu mengubah SETELAN robot (termasuk akun Windows-nya) memakai
            // robots.create: akun robot tidak boleh mengubah sandi Windows robot lain.
            requires(GET, "/api/robots", "robots.read"),
            requires(GET, "/api/robots/{name}", "robots.read"),
            requires(POST, "/api/robots/{name}/heartbeat", "robots.update"),
            requires(POST, "/api/robots", "robots.create"),
            requires(PUT, "/api/robots/{name}", "robots.create"),
            requires(DELETE, "/api/robots/{name}", "robots.delete"),
            requires(GET, "/api/machines", "machines.read"),
            // Pembaruan otomatis Robot Agent (V26): pemasang, versi sasaran, patokan per mesin.
            requires(GET, "/api/agent-updates", "machines.read"),
            requires(POST, "/api/agent-updates", "machines.update"),
            requires(PUT, "/api/agent-updates/target", "machines.update"),
            requires(PUT, "/api/agent-updates/machines/{name}", "machines.update"),
            requires(DELETE, "/api/agent-updates/{version}", "machines.update"),
            requires(POST, "/api/machines", "machines.create"),
            requires(PUT, "/api/machines/{name}", "machines.update"),
            requires(POST, "/api/machines/{name}/key", "machines.update"),
            requires(DELETE, "/api/machines/{name}/key", "machines.update"),
            requires(DELETE, "/api/machines/{name}", "machines.delete"),
            requires(GET, "/api/environments", "environments.read"),
            requires(POST, "/api/environments", "environments.create"),
            requires(DELETE, "/api/environments/{name}", "environments.delete"),

            // --- Robot Agent unattended (kontrak v2, ROBOT-API.md) ---
            open(POST, "/api/agent/login"),
            agent(POST, "/api/agent/heartbeat"),
            agent(POST, "/api/agent/jobs/claim"),
            agent(POST, "/api/agent/jobs/{id}/state"),
            agent(POST, "/api/agent/jobs/{id}/windows-credential"),
            agent(POST, "/api/agent/jobs/{id}/attachments"),
            agent(POST, "/api/agent/logs"),
            agent(GET, "/api/agent/triggers"),
            agent(GET, "/api/agent/ws"),
            agent(GET, "/api/agent/libraries/{name}/{version}/content"),
            agent(GET, "/api/agent/activities/{name}/{version}/content"),
            agent(GET, "/api/agent/updates/{version}/content"),

            // --- aplikasi eksternal (V27): token OAuth dan API pemicu job ---
            open(POST, "/api/oauth/token"),
            external(GET, "/api/external/v1/folders", ExternalScopes.FOLDERS_READ),
            external(GET, "/api/external/v1/processes", ExternalScopes.EXECUTION_READ),
            external(GET, "/api/external/v1/processes/{id}", ExternalScopes.EXECUTION_READ),
            external(POST, "/api/external/v1/jobs", ExternalScopes.JOBS_WRITE),
            external(GET, "/api/external/v1/jobs", ExternalScopes.JOBS_READ),
            external(GET, "/api/external/v1/jobs/{id}", ExternalScopes.JOBS_READ),
            external(POST, "/api/external/v1/jobs/{id}/cancel", ExternalScopes.JOBS_WRITE),
            external(GET, "/api/external/v1/triggers", ExternalScopes.JOBS_READ),
            external(POST, "/api/external/v1/triggers/{id}/enable", ExternalScopes.JOBS_WRITE),
            external(POST, "/api/external/v1/triggers/{id}/disable", ExternalScopes.JOBS_WRITE),
            external(GET, "/api/external/v1/queues", ExternalScopes.QUEUES_READ),
            external(GET, "/api/external/v1/queues/{name}/items", ExternalScopes.QUEUES_READ),
            external(POST, "/api/external/v1/queues/{name}/items", ExternalScopes.QUEUES_WRITE),
            external(GET, "/api/external/v1/assets", ExternalScopes.ASSETS_READ),
            external(GET, "/api/external/v1/assets/{name}", ExternalScopes.ASSETS_READ),
            external(PUT, "/api/external/v1/assets/{name}", ExternalScopes.ASSETS_WRITE),
            external(GET, "/api/external/v1/machines", ExternalScopes.MACHINES_READ),
            external(GET, "/api/external/v1/robots", ExternalScopes.ROBOTS_READ),
            external(GET, "/api/external/v1/logs", ExternalScopes.MONITORING_READ),
            external(GET, "/api/external/v1/audit", ExternalScopes.AUDIT_READ),
            external(GET, "/api/external/v1/calendars", ExternalScopes.ADMINISTRATION_READ),
            requires(GET, "/api/external-apps", "externalApps.read"),
            requires(GET, "/api/external-apps/settings", "externalApps.read"),
            requires(GET, "/api/external-apps/catalog", "externalApps.create", "externalApps.update"),
            requires(GET, "/api/external-apps/{id}", "externalApps.read"),
            requires(POST, "/api/external-apps", "externalApps.create"),
            requires(PUT, "/api/external-apps/{id}", "externalApps.update"),
            requires(POST, "/api/external-apps/{id}/activate", "externalApps.update"),
            requires(POST, "/api/external-apps/{id}/deactivate", "externalApps.update"),
            requires(POST, "/api/external-apps/{id}/secret", "externalApps.update"),
            requires(DELETE, "/api/external-apps/{id}", "externalApps.delete"),
            agent(POST, "/api/agent/update-status"),

            // --- catatan dan peringatan ---
            requires(GET, "/api/logs", "logs.read"),
            requires(GET, "/api/logs/filters", "logs.read"),
            requires(GET, "/api/logs/export", "logs.read"),
            requires(POST, "/api/logs", "logs.create"),
            requires(DELETE, "/api/logs", "logs.delete"),
            requires(GET, "/api/alerts", "alerts.read"),
            requires(GET, "/api/alerts/summary", "alerts.read"),
            requires(POST, "/api/alerts/{id}/read", "alerts.update"),
            requires(POST, "/api/alerts/read-all", "alerts.update"),

            // --- pengguna dan peran: daftar peran juga dibaca layar Pengguna ---
            requires(GET, "/api/users", "users.read"),
            requires(POST, "/api/users", "users.create", "users.update"),
            requires(DELETE, "/api/users/{username}", "users.delete"),
            requires(GET, "/api/roles", "roles.read", "users.read"),
            requires(GET, "/api/permissions", "roles.read"),
            requires(POST, "/api/roles", "roles.create"),
            requires(PUT, "/api/roles/{name}", "roles.update"),
            requires(DELETE, "/api/roles/{name}", "roles.delete"),

            // --- penyewa, lisensi, setelan, audit ---
            requires(GET, "/api/tenants", "settings.read"),
            requires(GET, "/api/licensing", "settings.read"),
            requires(GET, "/api/settings", "settings.read"),
            requires(GET, "/api/users/ad-lookup", "users.create", "users.update"),
            requires(POST, "/api/users/{username}/ad-unlink", "users.update"),
            requires(GET, "/api/settings/session-timeout", "settings.read"),
            requires(PUT, "/api/settings/session-timeout", "settings.update"),
            // Tautan installer Studio (V37): dibaca semua yang sudah masuk (menu profil).
            signedIn(GET, "/api/settings/studio-installer"),
            requires(PUT, "/api/settings/studio-installer", "settings.update"),
            requires(GET, "/api/audit", "audit.read"),
            requires(GET, "/api/audit/components", "audit.read"));

    private final PermissionChecker permissionChecker;
    private final AgentAccessService agentAccessService;
    private final AssistantSignInService assistantSignInService;
    private final DashboardSessionService dashboardSessionService;
    private final ExternalAppAuthenticator externalAppAuthenticator;

    @Override
    public boolean preHandle(@NonNull HttpServletRequest request, @NonNull HttpServletResponse response,
                             @NonNull Object handler) {
        // Hanya endpoint controller. Yang lain — berkas statis, halaman galat
        // bawaan — tidak punya aturan dan tidak perlu.
        if (!(handler instanceof HandlerMethod)) return true;

        Object pathPattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
        PermissionRule rule = pathPattern == null
                ? null
                : findRule(HttpMethod.valueOf(request.getMethod()), pathPattern.toString());

        if (rule == null) {
            log.error("Endpoint {} {} tidak punya aturan izin; ditolak.", request.getMethod(), pathPattern);
            throw ApiException.forbidden("Endpoint ini belum punya aturan izin.");
        }

        // Aplikasi eksternal (V27): jalurnya sendiri, tokennya sendiri — tidak pernah
        // lewat principal pengguna di bawah.
        if (rule.access() == Access.EXTERNAL) {
            externalAppAuthenticator.authenticate(request, response, rule.anyOfPermissions().getFirst());
            return true;
        }

        if (rule.access() == Access.PUBLIC) return true;

        OpenOrchestratorPrincipal principal = CurrentPrincipal.find()
                .orElseThrow(() -> ApiException.unauthorized(JwtAuthenticationFilter.INVALID_TOKEN_MESSAGE));

        // Sesi dasbor (V18): dicabut, habis umurnya, atau menganggur melewati
        // batas → 401 untuk SETIAP endpoint, walau tokennya belum kedaluwarsa.
        if (principal.isDashboard()) dashboardSessionService.requireActive(principal);

        if (principal.isAssistant()) {
            assistantSignInService.requireActive(principal);

            // Endpoint untuk orang hanya dibaca: mengubah profil, sandi, atau
            // folder tetap lewat dasbor, bukan lewat token yang tersimpan di PC.
            if (rule.access() == Access.AUTHENTICATED && !GET.matches(request.getMethod())) {
                throw ApiException.forbidden("Token Open Assistant tidak berlaku untuk endpoint ini. Pakai dasbor.");
            }
        }

        // V34: sandi yang dibuat pengelola harus diganti pemiliknya dulu. Token
        // yang sudah ada (mis. pengelola baru memasang tandanya) ikut tertahan.
        if (!ALLOWED_BEFORE_PASSWORD_CHANGE.contains(rule) && permissionChecker.mustChangePassword(principal)) {
            throw ApiException.forbidden(PASSWORD_CHANGE_REQUIRED_MESSAGE).withCode(PASSWORD_CHANGE_REQUIRED);
        }

        if (principal.isAgent()) {
            agentAccessService.requireCurrentKey(principal);

            if (rule.access() == Access.AGENT) return true;

            if (PACKAGE_CONTENT_PATH.equals(rule.pathPattern())) {
                Map<String, String> variables = pathVariables(request);

                if (agentAccessService.canDownloadPackage(principal, variables.get("name"), variables.get("version"))) {
                    return true;
                }

                throw ApiException.forbidden("Paket ini tidak sedang dijalankan robot di mesin ini.");
            }

            if (LIBRARY_CONTENT_PATH.equals(rule.pathPattern())) {
                Map<String, String> variables = pathVariables(request);

                if (agentAccessService.canDownloadLibrary(principal, variables.get("name"), variables.get("version"))) {
                    return true;
                }

                throw ApiException.forbidden("Library ini tidak dipakai job yang sedang dijalankan robot di mesin ini.");
            }

            throw ApiException.forbidden("Token Robot Agent hanya berlaku di /api/agent.");
        }

        if (rule.access() == Access.AGENT) {
            throw ApiException.forbidden("Endpoint ini khusus Robot Agent (masuk dengan machine key).");
        }

        if (principal.isExecutor()) {
            agentAccessService.requireActiveExecutor(principal);

            // Endpoint untuk orang (profil, beranda, anggota folder): executor tidak punya urusan di sana.
            if (rule.access() == Access.AUTHENTICATED && !FOLDER_LIST.equals(rule)) {
                throw ApiException.forbidden("Token executor tidak berlaku untuk endpoint ini.");
            }
        }

        if (rule.access() == Access.AUTHENTICATED) return true;

        for (String permission : rule.anyOfPermissions()) {
            if (permissionChecker.isAllowed(principal, permission)) return true;
        }

        throw PermissionChecker.denied(rule.anyOfPermissions().getFirst());
    }

    static PermissionRule findRule(HttpMethod method, String pathPattern) {
        for (PermissionRule rule : RULES) {
            if (rule.method().equals(method) && rule.pathPattern().equals(pathPattern)) return rule;
        }

        return null;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, String> pathVariables(HttpServletRequest request) {
        Object variables = request.getAttribute(HandlerMapping.URI_TEMPLATE_VARIABLES_ATTRIBUTE);
        return variables instanceof Map<?, ?> map ? (Map<String, String>) map : Map.of();
    }
}
