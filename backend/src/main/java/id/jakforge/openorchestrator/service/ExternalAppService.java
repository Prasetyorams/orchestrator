package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.common.ApiException;
import id.jakforge.openorchestrator.common.RequestBodies;
import id.jakforge.openorchestrator.common.Strings;
import id.jakforge.openorchestrator.common.Uuids;
import id.jakforge.openorchestrator.repository.ExternalAppRepository;
import id.jakforge.openorchestrator.security.ClientSecrets;
import id.jakforge.openorchestrator.security.ExternalScopes;
import id.jakforge.openorchestrator.security.OpenOrchestratorPrincipal;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.OffsetDateTime;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Aplikasi eksternal dari dasbor (V27): daftar, buat, ubah, aktif/nonaktif,
 * ganti secret, hapus.
 *
 * <p>Client secret hanya ada di jawaban buat dan ganti secret, sekali. Yang
 * disimpan hanya BCrypt-nya; tidak ada jalan untuk membacanya lagi.
 */
@Service
public class ExternalAppService {

    public static final String AUTH_METHOD = "OAuth 2.0 Client Credentials";
    static final int MAX_NAME_LENGTH = 120;
    static final int MAX_DESCRIPTION_LENGTH = 400;
    static final int MAX_SECRET_LIFETIME_DAYS = 730;
    static final int MAX_RESTRICTIONS = 500;
    private static final int RECENT_AUDIT = 25;

    private final ExternalAppRepository repository;
    private final Clock clock;
    private final int minTokenTtl;
    private final int maxTokenTtl;
    private final int defaultTokenTtl;

    public ExternalAppService(ExternalAppRepository repository, Clock clock,
                              @Value("${openorchestrator.external-apps.token-ttl-min-seconds:300}") int minTokenTtl,
                              @Value("${openorchestrator.external-apps.token-ttl-max-seconds:3600}") int maxTokenTtl,
                              @Value("${openorchestrator.external-apps.token-ttl-default-seconds:900}") int defaultTokenTtl) {
        this.repository = repository;
        this.clock = clock;
        this.minTokenTtl = Math.max(60, minTokenTtl);
        this.maxTokenTtl = Math.min(86_400, Math.max(this.minTokenTtl, maxTokenTtl));
        this.defaultTokenTtl = Math.min(this.maxTokenTtl, Math.max(this.minTokenTtl, defaultTokenTtl));
    }

    /** Pilihan formulir: scope, metode, dan batas umur token yang ditetapkan administrator server. */
    public Map<String, Object> settings() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("scopes", ExternalScopes.ALL);
        // Untuk formulir: sumber dan jenis akses tiap scope (V28, bentuk UiPath).
        result.put("scopeCatalog", ExternalScopes.ALL.stream().map(scope -> {
            String[] parts = scope.split("\\.");
            return Map.of("scope", scope, "resource", parts[1],
                    "access", parts.length == 2 ? (ExternalScopes.RESOURCES.get(parts[1]) ? "ReadWrite" : "Read") : parts[2]);
        }).toList());
        result.put("authenticationMethods", List.of(AUTH_METHOD));
        result.put("tokenTtlMinSeconds", minTokenTtl);
        result.put("tokenTtlMaxSeconds", maxTokenTtl);
        result.put("tokenTtlDefaultSeconds", defaultTokenTtl);
        result.put("maxSecretLifetimeDays", MAX_SECRET_LIFETIME_DAYS);
        return result;
    }

    public Map<String, Object> catalog(OpenOrchestratorPrincipal principal) {
        return repository.findCatalog(principal.tenantId());
    }

    public List<Map<String, Object>> list(OpenOrchestratorPrincipal principal, String search, String status) {
        String wanted = Strings.trimToNull(status);
        if (wanted != null && !ExternalAppRepository.ACTIVE.equals(wanted) && !ExternalAppRepository.INACTIVE.equals(wanted)) {
            throw ApiException.badRequest("Status harus Active atau Inactive.");
        }
        return repository.findAll(principal.tenantId(), search, wanted).stream().map(ExternalAppService::withMethod)
                .toList();
    }

    public Map<String, Object> details(OpenOrchestratorPrincipal principal, String idText) {
        UUID id = parseId(idText);
        Map<String, Object> app = withMethod(require(principal, id));
        app.put("folders", repository.findFolders(id));
        app.put("processes", repository.findProcesses(id));
        app.put("recentEvents", repository.findRecentAudit(principal.tenantId(), id, RECENT_AUDIT));
        return app;
    }

    /** Aplikasi baru, beserta client secret-nya — satu-satunya kali secret itu terlihat. */
    @Transactional
    public Map<String, Object> create(OpenOrchestratorPrincipal principal, Map<String, Object> body) {
        UUID tenantId = principal.tenantId();
        Fields fields = readFields(tenantId, body, null);
        String status = readStatus(body);
        OffsetDateTime secretExpiresAt = readSecretExpiry(body);

        UUID id = UUID.randomUUID();
        String clientId = ClientSecrets.newClientId();
        String secret = ClientSecrets.newSecret();

        repository.insert(id, tenantId, fields.name(), fields.description(), clientId, ClientSecrets.hash(secret),
                status, fields.tokenTtl(), principal.username(), secretExpiresAt);
        repository.replaceScopes(id, fields.scopes());
        repository.replaceFolders(id, fields.folders());
        repository.replaceProcesses(id, fields.processes());
        audit(principal, id, fields.name(), "Buat", "POST /api/external-apps");

        Map<String, Object> result = details(principal, id.toString());
        result.put("clientSecret", secret);
        return result;
    }

    @Transactional
    public Map<String, Object> update(OpenOrchestratorPrincipal principal, String idText, Map<String, Object> body) {
        UUID id = parseId(idText);
        require(principal, id);
        Fields fields = readFields(principal.tenantId(), body, id);

        repository.update(principal.tenantId(), id, fields.name(), fields.description(), fields.tokenTtl());
        repository.replaceScopes(id, fields.scopes());
        repository.replaceFolders(id, fields.folders());
        repository.replaceProcesses(id, fields.processes());
        audit(principal, id, fields.name(), "Ubah", "PUT /api/external-apps/{id}");

        return details(principal, id.toString());
    }

    /** Menonaktifkan langsung mematikan token yang sudah terbit. */
    @Transactional
    public Map<String, Object> setActive(OpenOrchestratorPrincipal principal, String idText, boolean active) {
        UUID id = parseId(idText);
        Map<String, Object> app = require(principal, id);
        repository.setStatus(principal.tenantId(), id, active ? ExternalAppRepository.ACTIVE : ExternalAppRepository.INACTIVE);
        audit(principal, id, (String) app.get("name"), active ? "Aktifkan" : "Nonaktifkan",
                "POST /api/external-apps/{id}/" + (active ? "activate" : "deactivate"));
        return details(principal, id.toString());
    }

    /** Secret baru, sekali tampil; secret dan token lama langsung tidak berlaku. */
    @Transactional
    public Map<String, Object> regenerateSecret(OpenOrchestratorPrincipal principal, String idText,
                                                Map<String, Object> body) {
        UUID id = parseId(idText);
        Map<String, Object> app = require(principal, id);
        String secret = ClientSecrets.newSecret();

        repository.rotateSecret(principal.tenantId(), id, ClientSecrets.hash(secret),
                readSecretExpiry(body == null ? Map.of() : body));
        audit(principal, id, (String) app.get("name"), "Ganti secret", "POST /api/external-apps/{id}/secret");

        Map<String, Object> result = details(principal, id.toString());
        result.put("clientSecret", secret);
        return result;
    }

    /**
     * Dihapus lunak. Ditolak selama job aplikasi ini belum berakhir: hentikan
     * atau tunggu job-nya dulu, supaya tidak ada job yatim yang tidak bisa
     * dilihat pembuatnya lagi.
     */
    @Transactional
    public void delete(OpenOrchestratorPrincipal principal, String idText) {
        UUID id = parseId(idText);
        Map<String, Object> app = require(principal, id);

        int active = repository.countActiveJobs(id);
        if (active > 0) {
            throw ApiException.conflict("Aplikasi ini masih punya " + active + " job yang belum selesai. Nonaktifkan"
                    + " aplikasinya, lalu tunggu atau hentikan job-nya dulu.").withCode("EXTERNAL_APP_HAS_ACTIVE_JOBS");
        }

        repository.softDelete(principal.tenantId(), id);
        audit(principal, id, (String) app.get("name"), "Hapus", "DELETE /api/external-apps/{id}");
    }

    // ----------------------------------------------------------------- bantu

    private record Fields(String name, String description, Set<String> scopes, Set<UUID> folders,
                          Set<UUID> processes, int tokenTtl) {
    }

    private Fields readFields(UUID tenantId, Map<String, Object> body, UUID exceptId) {
        String name = RequestBodies.trimmedText(body, "name");
        if (name == null || name.isEmpty()) throw ApiException.badRequest("Nama aplikasi wajib diisi.");
        if (name.length() > MAX_NAME_LENGTH) {
            throw ApiException.badRequest("Nama aplikasi paling panjang " + MAX_NAME_LENGTH + " karakter.");
        }
        if (repository.nameExists(tenantId, name, exceptId)) {
            throw ApiException.conflict("Aplikasi bernama '" + name + "' sudah ada.").withCode("EXTERNAL_APP_NAME_EXISTS");
        }

        String description = Strings.trimToNull(RequestBodies.text(body, "description"));
        if (description != null && description.length() > MAX_DESCRIPTION_LENGTH) {
            throw ApiException.badRequest("Keterangan paling panjang " + MAX_DESCRIPTION_LENGTH + " karakter.");
        }

        String method = Strings.trimToNull(RequestBodies.text(body, "authenticationMethod"));
        if (method != null && !AUTH_METHOD.equalsIgnoreCase(method) && !"client_credentials".equalsIgnoreCase(method)) {
            throw ApiException.badRequest("Metode autentikasi yang didukung hanya " + AUTH_METHOD + ".");
        }

        Set<String> scopes = new LinkedHashSet<>();
        for (Object scope : listOf(body, "scopes")) {
            if (!(scope instanceof String text) || !ExternalScopes.ALL.contains(text)) {
                throw ApiException.badRequest("Scope tidak dikenal: '" + scope + "'. Pilih dari "
                        + String.join(", ", ExternalScopes.ALL) + ".");
            }
            scopes.add(text);
        }
        if (scopes.isEmpty()) throw ApiException.badRequest("Pilih minimal satu scope.");

        Set<UUID> folders = uuids(body, "folderIds", "Folder");
        Set<UUID> processes = uuids(body, "processIds", "Proses");
        if (folders.isEmpty() && processes.isEmpty()) {
            throw ApiException.badRequest("Pilih minimal satu folder atau proses yang boleh diakses aplikasi ini.");
        }

        Set<UUID> knownFolders = repository.findSharedFolderIds(tenantId, folders);
        if (knownFolders.size() != folders.size()) throw ApiException.badRequest("Ada folder yang tidak ada.");

        Map<UUID, UUID> processFolders = repository.findProcessFolders(tenantId, processes);
        if (processFolders.size() != processes.size()) throw ApiException.badRequest("Ada proses yang tidak ada.");
        if (!folders.isEmpty() && !folders.containsAll(processFolders.values())) {
            throw ApiException.badRequest("Proses yang dipilih harus berada di folder yang dipilih.");
        }

        Integer ttl = RequestBodies.optionalInteger(body, "tokenTtlSeconds");
        int tokenTtl = ttl == null ? defaultTokenTtl : ttl;
        if (tokenTtl < minTokenTtl || tokenTtl > maxTokenTtl) {
            throw ApiException.badRequest("Umur token harus " + minTokenTtl + " sampai " + maxTokenTtl + " detik.");
        }

        return new Fields(name, description, scopes, folders, processes, tokenTtl);
    }

    private static String readStatus(Map<String, Object> body) {
        String status = Strings.trimToNull(RequestBodies.text(body, "status"));
        if (status == null) return ExternalAppRepository.ACTIVE;
        if (ExternalAppRepository.ACTIVE.equalsIgnoreCase(status)) return ExternalAppRepository.ACTIVE;
        if (ExternalAppRepository.INACTIVE.equalsIgnoreCase(status)) return ExternalAppRepository.INACTIVE;
        throw ApiException.badRequest("Status harus Active atau Inactive.");
    }

    /** null = secret tidak kedaluwarsa. */
    private OffsetDateTime readSecretExpiry(Map<String, Object> body) {
        Integer days = RequestBodies.optionalInteger(body, "secretLifetimeDays");
        if (days == null) return null;
        if (days < 1 || days > MAX_SECRET_LIFETIME_DAYS) {
            throw ApiException.badRequest("Masa berlaku secret harus 1 sampai " + MAX_SECRET_LIFETIME_DAYS + " hari.");
        }
        return OffsetDateTime.now(clock).plusDays(days);
    }

    private static List<?> listOf(Map<String, Object> body, String field) {
        Object value = RequestBodies.valueOf(body, field);
        if (value == null) return List.of();
        if (!(value instanceof List<?> list)) throw ApiException.badRequest(field + " harus berupa daftar.");
        if (list.size() > MAX_RESTRICTIONS) throw ApiException.badRequest(field + " terlalu banyak.");
        return list;
    }

    private static Set<UUID> uuids(Map<String, Object> body, String field, String label) {
        Set<UUID> ids = new LinkedHashSet<>();
        for (Object value : listOf(body, field)) {
            UUID id = value instanceof String text ? Uuids.parseOrNull(text) : null;
            if (id == null) throw ApiException.badRequest(label + " tidak dikenal: '" + value + "'.");
            ids.add(id);
        }
        return ids;
    }

    private Map<String, Object> require(OpenOrchestratorPrincipal principal, UUID id) {
        return repository.findById(principal.tenantId(), id)
                .orElseThrow(() -> ApiException.notFound("Aplikasi eksternal tidak ada."));
    }

    private static UUID parseId(String text) {
        UUID id = Uuids.parseOrNull(text);
        if (id == null) throw ApiException.notFound("Aplikasi eksternal tidak ada.");
        return id;
    }

    private static Map<String, Object> withMethod(Map<String, Object> row) {
        Map<String, Object> result = new LinkedHashMap<>(row);
        result.put("authenticationMethod", AUTH_METHOD);
        return result;
    }

    private void audit(OpenOrchestratorPrincipal principal, UUID appId, String name, String action, String detail) {
        repository.insertManagementAudit(principal.tenantId(), appId, principal.username(), action, name, detail);
    }
}
