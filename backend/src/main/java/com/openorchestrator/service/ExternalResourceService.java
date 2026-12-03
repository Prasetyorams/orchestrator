package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.common.Uuids;
import com.openorchestrator.dto.request.AddQueueItemRequest;
import com.openorchestrator.dto.response.CreatedResponse;
import com.openorchestrator.model.AssetType;
import com.openorchestrator.model.LogLevel;
import com.openorchestrator.model.QueueItemStatus;
import com.openorchestrator.repository.AssetRepository;
import com.openorchestrator.repository.CalendarRepository;
import com.openorchestrator.repository.ExternalAppRepository;
import com.openorchestrator.repository.ExternalResourceRepository;
import com.openorchestrator.repository.QueueRepository;
import com.openorchestrator.security.ExternalAppContext;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Sumber lain di API eksternal (V28) — pemicu, antrean, aset, mesin, robot,
 * catatan, audit, kalender — selalu dalam folder yang boleh dibuka aplikasinya:
 * daftar foldernya, atau folder dari daftar prosesnya.
 *
 * <p>Perubahan memakai jalan yang sama dengan dasbor: butir antrean lewat
 * {@link QueueService#addItem} (pemicu antrean ikut dinilai), pemicu lewat
 * {@link TriggerService#toggle}.
 */
@Service
@RequiredArgsConstructor
public class ExternalResourceService {

    static final int DEFAULT_LIMIT = 100;
    static final int MAX_LOG_LIMIT = 1000;
    static final int MAX_AUDIT_LIMIT = 500;
    private static final String QUEUE_NOT_FOUND = "Antrean tidak ada atau tidak boleh dibuka aplikasi ini.";
    private static final String ASSET_NOT_FOUND = "Aset tidak ada atau tidak boleh dibuka aplikasi ini.";
    private static final String TRIGGER_NOT_FOUND = "Pemicu tidak ada atau tidak boleh dibuka aplikasi ini.";

    private final ExternalAppRepository appRepository;
    private final ExternalResourceRepository repository;
    private final QueueRepository queueRepository;
    private final QueueService queueService;
    private final AssetRepository assetRepository;
    private final CalendarRepository calendarRepository;
    private final TriggerService triggerService;

    /** Folder yang boleh dibuka aplikasi ini. */
    Set<UUID> folders(ExternalAppContext app) {
        Set<UUID> folders = new LinkedHashSet<>();
        for (Map<String, Object> row : appRepository.findAccessibleFolders(app.appId())) {
            folders.add(UUID.fromString((String) row.get("id")));
        }
        return folders;
    }

    // ----------------------------------------------------------------- pemicu (OR.Jobs)

    public List<Map<String, Object>> triggers(ExternalAppContext app) {
        return repository.findTriggers(app.tenantId(), app.appId(), null).stream().map(ExternalResourceService::triggerView)
                .toList();
    }

    /** Nyalakan atau matikan pemicu lewat jalan yang sama dengan dasbor. */
    @Transactional
    public Map<String, Object> setTriggerEnabled(ExternalAppContext app, String idText, boolean enabled) {
        Map<String, Object> trigger = requireTrigger(app, idText);

        if (enabled != Boolean.TRUE.equals(trigger.get("enabled"))) {
            triggerService.toggle(principal(app), (String) trigger.get("name"), (String) trigger.get("folderId"));
        }
        return triggerView(requireTrigger(app, idText));
    }

    private Map<String, Object> requireTrigger(ExternalAppContext app, String idText) {
        UUID id = Uuids.parseOrNull(idText);
        if (id == null) throw ApiException.notFound(TRIGGER_NOT_FOUND).withCode("TriggerNotFound");
        return repository.findTriggers(app.tenantId(), app.appId(), id).stream().findFirst()
                .orElseThrow(() -> ApiException.notFound(TRIGGER_NOT_FOUND).withCode("TriggerNotFound"));
    }

    private static Map<String, Object> triggerView(Map<String, Object> row) {
        Map<String, Object> trigger = new LinkedHashMap<>();
        trigger.put("triggerId", row.get("id"));
        trigger.put("name", row.get("name"));
        trigger.put("type", row.get("type"));
        trigger.put("processId", row.get("processId"));
        trigger.put("processName", row.get("processName"));
        trigger.put("folderId", row.get("folderId"));
        trigger.put("enabled", row.get("enabled"));
        trigger.put("cron", row.get("cron"));
        trigger.put("intervalMinutes", "Queue".equals(row.get("type")) || row.get("cron") != null ? null : row.get("intervalMinutes"));
        trigger.put("queueName", row.get("queueName"));
        trigger.put("timezone", row.get("timezone"));
        trigger.put("nextRunAt", row.get("nextRunAt"));
        trigger.put("lastRunAt", row.get("lastRunAt"));
        return trigger;
    }

    // ----------------------------------------------------------------- antrean (OR.Queues)

    public List<Map<String, Object>> queues(ExternalAppContext app) {
        List<Map<String, Object>> result = new ArrayList<>();
        for (UUID folder : folders(app)) {
            for (Map<String, Object> row : queueRepository.findAll(app.tenantId(), folder)) {
                Map<String, Object> queue = new LinkedHashMap<>();
                queue.put("name", row.get("name"));
                queue.put("description", row.get("description"));
                queue.put("folderId", row.get("folderId"));
                queue.put("maxRetries", row.get("maxRetries"));
                queue.put("acceptDuplicates", row.get("acceptDuplicates"));
                queue.put("newCount", row.get("newCount"));
                queue.put("inProgressCount", row.get("inProgressCount"));
                queue.put("successfulCount", row.get("successfulCount"));
                queue.put("failedCount", row.get("failedCount"));
                result.add(queue);
            }
        }
        return result;
    }

    public List<Map<String, Object>> queueItems(ExternalAppContext app, String name, String status, String limitText) {
        requireQueue(app, name);
        QueueItemStatus wanted = status == null || status.isBlank() ? null : QueueItemStatus.parse(status);
        if (status != null && !status.isBlank() && wanted == null) {
            throw ApiException.badRequest("status butir tidak dikenal.").withCode("InvalidRequest");
        }
        return queueRepository.findItems(app.tenantId(), name, wanted == null ? null : wanted.name(),
                limit(limitText, DEFAULT_LIMIT, MAX_LOG_LIMIT));
    }

    /** Tambah butir lewat QueueService: aturan kembar dan pemicu antreannya sama dengan robot. */
    @Transactional
    public CreatedResponse addQueueItem(ExternalAppContext app, String name, Map<String, Object> body) {
        requireQueue(app, name);
        return queueService.addItem(principal(app), name, AddQueueItemRequest.fromBody(body));
    }

    private void requireQueue(ExternalAppContext app, String name) {
        UUID folder = name == null ? null : queueRepository.findFolderId(app.tenantId(), name).orElse(null);
        if (folder == null || !folders(app).contains(folder)) {
            throw ApiException.notFound(QUEUE_NOT_FOUND).withCode("QueueNotFound");
        }
    }

    // ----------------------------------------------------------------- aset (OR.Assets)

    /** Nilai hanya untuk Text, Integer, dan Bool; Credential hanya nama penggunanya; Secret tanpa isi. */
    public List<Map<String, Object>> assets(ExternalAppContext app) {
        return repository.findAssets(app.tenantId(), folders(app), null).stream().map(ExternalResourceService::assetView)
                .toList();
    }

    public Map<String, Object> asset(ExternalAppContext app, String name, String folderId) {
        return assetView(requireAsset(app, name, folderId));
    }

    /** Ganti nilai aset Text, Integer, atau Bool yang sudah ada; aset rahasia tidak bisa diubah lewat API ini. */
    @Transactional
    public Map<String, Object> setAssetValue(ExternalAppContext app, String name, String folderId,
                                             Map<String, Object> body) {
        Map<String, Object> row = requireAsset(app, name, folderId);
        AssetType type = AssetType.parse((String) row.get("type"));
        if (type == null || type.isSecret()) {
            throw ApiException.forbidden("Aset Credential dan Secret tidak bisa diubah lewat API eksternal.")
                    .withCode("AssetNotWritable");
        }

        Object value = body.get("value");
        if (!(value instanceof String) && !(value instanceof Number) && !(value instanceof Boolean)) {
            throw ApiException.badRequest("value wajib diisi (teks, angka, atau true/false).").withCode("InvalidRequest");
        }
        String text = value.toString();
        AssetService.validateValue(type, text);

        assetRepository.update(app.tenantId(), UUID.fromString((String) row.get("id")), type.name(), null, text, false, (String) row.get("description"),
                (String) row.get("scope"));
        return assetView(requireAsset(app, name, (String) row.get("folderId")));
    }

    /** Nama aset unik per folder: yang ada di beberapa folder harus disebut foldernya, tidak ditebak. */
    private Map<String, Object> requireAsset(ExternalAppContext app, String name, String folderId) {
        List<Map<String, Object>> assets = repository.findAssets(app.tenantId(), folders(app), name).stream()
                .filter(row -> folderId == null || folderId.isBlank() || folderId.trim().equalsIgnoreCase((String) row.get("folderId")))
                .toList();

        if (assets.isEmpty()) throw ApiException.notFound(ASSET_NOT_FOUND).withCode("AssetNotFound");
        if (assets.size() > 1) {
            throw ApiException.conflict("Aset '" + name + "' ada di beberapa folder. Sebutkan folderId.")
                    .withCode("AssetInMultipleFolders");
        }

        return assets.getFirst();
    }

    private static Map<String, Object> assetView(Map<String, Object> row) {
        Map<String, Object> asset = new LinkedHashMap<>();
        asset.put("name", row.get("name"));
        asset.put("type", row.get("type"));
        asset.put("description", row.get("description"));
        asset.put("folderId", row.get("folderId"));
        asset.put("value", row.get("value"));
        if ("Credential".equals(row.get("type"))) asset.put("username", row.get("username"));
        asset.put("updatedAt", row.get("updatedAt"));
        return asset;
    }

    // ----------------------------------------------------------------- mesin, robot (OR.Machines, OR.Robots)

    public List<Map<String, Object>> machines(ExternalAppContext app) {
        return repository.findMachines(app.tenantId(), folders(app));
    }

    public List<Map<String, Object>> robots(ExternalAppContext app) {
        return repository.findRobots(app.tenantId(), folders(app));
    }

    // ----------------------------------------------------------------- catatan, audit (OR.Monitoring, OR.Audit)

    public List<Map<String, Object>> logs(ExternalAppContext app, Map<String, String> query) {
        UUID jobId = optionalUuid(query.get("jobId"), "jobId");
        List<String> levels = new ArrayList<>();
        String level = query.get("level");
        if (level != null && !level.isBlank()) {
            for (String part : level.split(",")) {
                LogLevel parsed = LogLevel.parseStrict(part);
                if (parsed == null) throw ApiException.badRequest("level tidak dikenal: '" + part.trim() + "'.").withCode("InvalidRequest");
                levels.addAll(parsed.storedSpellings());
            }
        }

        return repository.findLogs(app.tenantId(), app.appId(), jobId, levels, instant(query.get("from"), "from"),
                instant(query.get("to"), "to"), limit(query.get("limit"), DEFAULT_LIMIT, MAX_LOG_LIMIT)).stream()
                .map(row -> {
                    Map<String, Object> log = new LinkedHashMap<>(row);
                    log.put("fields", LogFields.fromJson(row.get("fields")));
                    return log;
                }).toList();
    }

    public List<Map<String, Object>> audit(ExternalAppContext app, Map<String, String> query) {
        String component = query.get("component");
        return repository.findAudit(app.tenantId(), component == null || component.isBlank() ? null : component.trim(),
                instant(query.get("from"), "from"), instant(query.get("to"), "to"),
                limit(query.get("limit"), DEFAULT_LIMIT, MAX_AUDIT_LIMIT));
    }

    // ----------------------------------------------------------------- kalender (OR.Administration)

    public List<Map<String, Object>> calendars(ExternalAppContext app) {
        List<Map<String, Object>> result = new ArrayList<>();
        for (Map<String, Object> row : calendarRepository.findAll(app.tenantId())) {
            Map<String, Object> calendar = new LinkedHashMap<>();
            calendar.put("calendarId", row.get("id"));
            calendar.put("name", row.get("name"));
            calendar.put("description", row.get("description"));
            calendar.put("nonWorkingDays", calendarRepository.findDates(UUID.fromString((String) row.get("id"))).stream()
                    .sorted().map(LocalDate::toString).toList());
            result.add(calendar);
        }
        return result;
    }

    // ----------------------------------------------------------------- bantu

    private static OpenOrchestratorPrincipal principal(ExternalAppContext app) {
        return OpenOrchestratorPrincipal.externalApp(app.appId(), app.tenantId(), app.name());
    }

    private static int limit(String text, int defaultValue, int max) {
        if (text == null || text.isBlank()) return defaultValue;
        try {
            int value = Integer.parseInt(text.trim());
            if (value < 1 || value > max) throw new NumberFormatException();
            return value;
        } catch (NumberFormatException e) {
            throw ApiException.badRequest("limit harus 1 sampai " + max + ".").withCode("InvalidRequest");
        }
    }

    private static Instant instant(String text, String field) {
        if (text == null || text.isBlank()) return null;
        try {
            return Instant.parse(text.trim());
        } catch (DateTimeParseException e) {
            throw ApiException.badRequest(field + " harus waktu ISO-8601 UTC, mis. 2026-12-01T00:00:00Z.")
                    .withCode("InvalidRequest");
        }
    }

    private static UUID optionalUuid(String text, String field) {
        if (text == null || text.isBlank()) return null;
        UUID id = Uuids.parseOrNull(text.trim());
        if (id == null) throw ApiException.badRequest(field + " bukan Id yang sah.").withCode("InvalidRequest");
        return id;
    }
}
