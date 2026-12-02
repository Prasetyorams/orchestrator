package id.jakforge.openorchestrator.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import id.jakforge.openorchestrator.common.ApiException;
import id.jakforge.openorchestrator.common.Hashes;
import id.jakforge.openorchestrator.common.Uuids;
import id.jakforge.openorchestrator.dto.request.CreateJobRequest;
import id.jakforge.openorchestrator.dto.response.JobsCreatedResponse;
import id.jakforge.openorchestrator.model.LogLevel;
import id.jakforge.openorchestrator.repository.ExternalAppRepository;
import id.jakforge.openorchestrator.repository.JobRepository;
import id.jakforge.openorchestrator.repository.LogRepository;
import id.jakforge.openorchestrator.repository.PackageRepository;
import id.jakforge.openorchestrator.security.ExternalAppContext;
import id.jakforge.openorchestrator.security.OpenOrchestratorPrincipal;
import id.jakforge.openorchestrator.security.RateLimiter;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.regex.Pattern;

/**
 * API eksternal untuk memicu robot unattended (V27): proses yang boleh
 * dipakai, membuat job, membaca dan membatalkan job milik aplikasi itu.
 *
 * <p>Job dibuat lewat {@link JobService#create} — mesin eksekusi yang sama
 * dengan Start Job di dasbor — lalu ditandai hanya untuk Robot Agent dengan
 * robot Unattended. Statusnya dibaca dari tabel jobs apa adanya: tidak ada
 * status yang dikarang di sini.
 */
@Service
@RequiredArgsConstructor
public class ExternalJobService {

    static final String JOB_SOURCE = "ExternalApp";
    static final int MAX_INPUT_BYTES = 64 * 1024;
    static final int JOBS_PER_MINUTE = 30;
    static final int DEFAULT_PAGE_SIZE = 20;
    static final int MAX_PAGE_SIZE = 100;
    private static final Pattern IDEMPOTENCY_KEY = Pattern.compile("[A-Za-z0-9._:-]{1,100}");
    private static final String PROCESS_NOT_FOUND = "Proses tidak ada atau tidak boleh dipakai aplikasi ini.";
    private static final String JOB_NOT_FOUND = "Job tidak ada atau bukan milik aplikasi ini.";

    /** Status yang dibaca klien, dari keadaan job di Orchestrator. */
    static final Map<String, List<String>> STATUS_STATES = Map.of(
            "Pending", List.of("PENDING", "ASSIGNED", "PREPARING_SESSION"),
            "Running", List.of("RUNNING", "UNRESPONSIVE"),
            "Stopping", List.of("STOPPING"),
            "Successful", List.of("SUCCESSFUL"),
            "Faulted", List.of("FAULTED"),
            "Stopped", List.of("STOPPED"));

    private static final ObjectMapper JSON = new ObjectMapper().configure(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS, true);

    private final ExternalAppRepository repository;
    private final JobService jobService;
    private final JobRepository jobRepository;
    private final PackageRepository packageRepository;
    private final LogRepository logRepository;
    private final RateLimiter rateLimiter;
    private final StartJobOptionsService startJobOptionsService;

    /** Argumen titik masuk per versi paket; isi versi paket tidak pernah berubah. */
    private final Map<String, List<ProcessArguments.Argument>> argumentCache = new ConcurrentHashMap<>();

    // ----------------------------------------------------------------- proses dan folder

    public List<Map<String, Object>> processes(ExternalAppContext app) {
        return repository.findAccessibleProcesses(app.tenantId(), app.appId(), null).stream()
                .map(row -> processView(app, row)).toList();
    }

    public Map<String, Object> process(ExternalAppContext app, String idText) {
        UUID processId = Uuids.parseOrNull(idText);
        if (processId == null) throw ApiException.notFound(PROCESS_NOT_FOUND).withCode("ProcessNotFound");
        return repository.findAccessibleProcesses(app.tenantId(), app.appId(), processId).stream().findFirst()
                .map(row -> processView(app, row))
                .orElseThrow(() -> ApiException.notFound(PROCESS_NOT_FOUND).withCode("ProcessNotFound"));
    }

    public List<Map<String, Object>> folders(ExternalAppContext app) {
        return repository.findAccessibleFolders(app.appId()).stream().map(row -> {
            Map<String, Object> folder = new LinkedHashMap<>();
            folder.put("folderId", row.get("id"));
            folder.put("name", row.get("name"));
            return folder;
        }).toList();
    }

    // ----------------------------------------------------------------- job

    /** Hasil membuat job: jawabannya, dan apakah ini ulangan Idempotency-Key yang sama. */
    public record Created(Map<String, Object> job, boolean replayed) {
    }

    @Transactional
    public Created createJob(ExternalAppContext app, Map<String, Object> body, String idempotencyKey) {
        if (!rateLimiter.tryAcquire("app-jobs:" + app.appId(), JOBS_PER_MINUTE, Duration.ofMinutes(1))) {
            throw ApiException.tooManyRequests("Terlalu banyak job dari aplikasi ini dalam semenit.").withCode("RateLimited");
        }

        UUID processId = Uuids.parseOrNull(body.get("processId") instanceof String text ? text : null);
        if (processId == null) throw ApiException.badRequest("processId wajib diisi (Id proses).").withCode("InvalidRequest");

        Map<String, Object> process = repository.findAccessibleProcesses(app.tenantId(), app.appId(), processId).stream()
                .findFirst().orElseThrow(() -> ApiException.notFound(PROCESS_NOT_FOUND).withCode("ProcessNotFound"));
        UUID folderId = Uuids.parseOrNull((String) process.get("folderId"));

        Object requestedFolder = body.get("folderId");
        if (requestedFolder != null && !(requestedFolder instanceof String text && folderId != null
                && folderId.equals(Uuids.parseOrNull(text)))) {
            throw ApiException.badRequest("folderId tidak cocok dengan folder proses ini.").withCode("FolderMismatch");
        }

        Map<String, Object> input = inputOf(body.get("inputArguments"));
        String inputJson = input.isEmpty() ? null : toJson(input);
        if (inputJson != null && inputJson.getBytes(StandardCharsets.UTF_8).length > MAX_INPUT_BYTES) {
            throw ApiException.tooLarge("inputArguments paling besar " + (MAX_INPUT_BYTES / 1024) + " KB.")
                    .withCode("InputTooLarge");
        }

        String key = idempotencyKey == null || idempotencyKey.isBlank() ? null : idempotencyKey.trim();
        if (key != null && !IDEMPOTENCY_KEY.matcher(key).matches()) {
            throw ApiException.badRequest("Idempotency-Key paling panjang 100 karakter: huruf, angka, . _ : -.")
                    .withCode("InvalidIdempotencyKey");
        }
        Target target = Target.of(body);

        // Sasaran ikut dicap hanya kalau dikirim: permintaan tanpa robot/mesin
        // tetap punya cap yang sama dengan sebelum medan ini ada.
        Map<String, Object> hashed = new TreeMap<>(Map.of("processId", processId.toString(), "inputArguments", input));
        hashed.putAll(target.fields());
        String requestHash = Hashes.sha256Hex(toJson(hashed).getBytes(StandardCharsets.UTF_8));

        if (key != null) {
            repository.lockIdempotencyKey(app.appId(), key);
            Map<String, Object> earlier = repository.findJobByKey(app.appId(), key).orElse(null);
            if (earlier != null) {
                if (!requestHash.equals(earlier.get("requestSha256"))) {
                    throw ApiException.conflict("Idempotency-Key ini sudah dipakai untuk permintaan lain.")
                            .withCode("IdempotencyKeyReused");
                }
                UUID jobId = Uuids.parseOrNull((String) earlier.get("jobId"));
                return new Created(requireJob(app, jobId), true);
            }
        }

        if (!Boolean.TRUE.equals(process.get("deployable"))) {
            throw ApiException.conflict("Proses ini belum punya paket yang bisa dijalankan.").withCode("ProcessNotDeployable");
        }

        List<ProcessArguments.Argument> schema = argumentsOf(app, process);
        if (schema != null) {
            List<String> problems = ProcessArguments.validate(schema, input);
            if (!problems.isEmpty()) {
                throw ApiException.badRequest(String.join(" ", problems)).withCode("InvalidArguments");
            }
        }

        // Tanpa robot unattended yang bisa mengambilnya, job hanya akan menunggu
        // selamanya — ditolak sekarang, tidak pernah dialihkan ke robot attended.
        List<Map<String, Object>> targets = repository.findUnattendedTargets(folderId);
        if (targets.isEmpty()) {
            throw ApiException.conflict("Belum ada robot Unattended (Robot Agent) yang ditugaskan ke folder proses ini"
                    + " dengan mesin terdaftar dan aktif di folder itu.").withCode("NoUnattendedRobot");
        }

        OpenOrchestratorPrincipal principal = OpenOrchestratorPrincipal.externalApp(app.appId(), app.tenantId(), app.name());
        Map<String, Object> chosen = target.resolve(targets);
        String robotName = chosen == null || target.robotless() ? null : (String) chosen.get("robotName");
        String machineName = chosen == null ? null : (String) chosen.get("machineName");

        // Robot/mesin yang DIPILIH harus online saat ini, sama dengan Start Job
        // di dasbor: job untuk mesin yang mati hanya akan Pending tanpa kepastian.
        // "Robot mana pun" boleh menunggu Robot Agent mana saja di folder ini.
        if (machineName != null) {
            StartJobOptionsService.MachineOption machine = startJobOptionsService.forFolder(principal, folderId)
                    .machine(machineName).orElse(null);
            if (machine == null) {
                throw ApiException.conflict("Mesin '" + machineName + "' belum punya runtime, jadi tidak bisa"
                        + " menjalankan job.").withCode("MachineNotAvailable").withState("NO_RUNTIME");
            }
            if (!machine.online()) {
                throw ApiException.conflict("Mesin '" + machineName + "' sedang "
                                + StartJobOptionsService.statusWord(machine.status())
                                + ": Robot Agent di mesin itu tidak tersambung ke Orchestrator. Jalankan Robot Agent-nya,"
                                + " atau kirim tanpa robot/mesin agar robot Unattended mana pun di folder ini mengambilnya.")
                        .withCode("MachineNotAvailable").withState(machine.status());
            }
        }

        JobsCreatedResponse created = jobService.create(principal, new CreateJobRequest(null, robotName, machineName,
                JOB_SOURCE, null, inputJson, folderId.toString(), null, 1, false, processId.toString(), null, null));
        UUID jobId = UUID.fromString(created.id());

        jobRepository.markUnattendedOnly(jobId);
        repository.insertJobLink(jobId, app.appId(), key, requestHash);
        logRepository.insertJobEntry(app.tenantId(), LogLevel.INFO,
                "Dijalankan aplikasi eksternal '" + app.name() + "'.", null, (String) process.get("name"), jobId);

        return new Created(requireJob(app, jobId), false);
    }

    public Map<String, Object> job(ExternalAppContext app, String jobIdText) {
        return requireJob(app, Uuids.parseOrNull(jobIdText));
    }

    public Map<String, Object> jobs(ExternalAppContext app, Map<String, String> query) {
        UUID folderId = optionalUuid(query.get("folderId"), "folderId");
        UUID processId = optionalUuid(query.get("processId"), "processId");

        List<String> states = null;
        String status = query.get("status");
        if (status != null && !status.isBlank()) {
            states = STATUS_STATES.entrySet().stream().filter(e -> e.getKey().equalsIgnoreCase(status.trim()))
                    .map(Map.Entry::getValue).findFirst().orElseThrow(() -> ApiException.badRequest(
                            "status harus salah satu dari: " + String.join(", ", new TreeMap<>(STATUS_STATES).keySet())
                                    + ".").withCode("InvalidRequest"));
        }

        Instant from = optionalInstant(query.get("from"), "from");
        Instant to = optionalInstant(query.get("to"), "to");
        int page = optionalInt(query.get("page"), 1, "page");
        int size = optionalInt(query.get("size"), DEFAULT_PAGE_SIZE, "size");
        if (page < 1 || size < 1 || size > MAX_PAGE_SIZE) {
            throw ApiException.badRequest("page mulai dari 1; size 1 sampai " + MAX_PAGE_SIZE + ".").withCode("InvalidRequest");
        }

        List<Map<String, Object>> rows = repository.searchJobs(app.tenantId(), app.appId(), folderId, processId, states,
                from, to, size, (page - 1) * size, false);
        long total = ((Number) repository.searchJobs(app.tenantId(), app.appId(), folderId, processId, states, from, to,
                0, 0, true).getFirst().get("total")).longValue();

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("items", rows.stream().map(ExternalJobService::jobView).toList());
        result.put("page", page);
        result.put("size", size);
        result.put("total", total);
        return result;
    }

    /**
     * Batalkan job milik aplikasi ini lewat jalan yang sama dengan tombol
     * Hentikan di dasbor: yang menunggu langsung Stopped, yang berjalan diminta
     * berhenti rapi lewat denyut Robot Agent.
     */
    @Transactional
    public Map<String, Object> cancel(ExternalAppContext app, String jobIdText) {
        Map<String, Object> job = requireJob(app, Uuids.parseOrNull(jobIdText));
        String status = (String) job.get("status");

        if ("Successful".equals(status) || "Faulted".equals(status) || "Stopped".equals(status)) {
            throw ApiException.conflict("Job ini sudah berakhir (" + status + ").").withCode("JobAlreadyFinished");
        }

        if (!"Stopping".equals(status)) {
            jobService.requestStop(OpenOrchestratorPrincipal.externalApp(app.appId(), app.tenantId(), app.name()),
                    (String) job.get("jobId"));
        }

        return requireJob(app, UUID.fromString((String) job.get("jobId")));
    }

    // ----------------------------------------------------------------- sasaran

    /**
     * Robot dan/atau mesin yang diminta untuk job ini (opsional), lewat id
     * (dari GET /robots dan /machines) atau namanya — salah satu per jenis.
     * Kosong = robot Unattended mana pun di folder proses.
     */
    record Target(UUID robotId, String robotName, UUID machineId, String machineName) {

        static Target of(Map<String, Object> body) {
            Target target = new Target(idField(body, "robotId"), nameField(body, "robotName"),
                    idField(body, "machineId"), nameField(body, "machineName"));
            if (target.robotId() != null && target.robotName() != null) {
                throw ApiException.badRequest("Isi robotId atau robotName, salah satu saja.").withCode("InvalidRequest");
            }
            if (target.machineId() != null && target.machineName() != null) {
                throw ApiException.badRequest("Isi machineId atau machineName, salah satu saja.").withCode("InvalidRequest");
            }
            return target;
        }

        boolean robotless() {
            return robotId == null && robotName == null;
        }

        boolean machineless() {
            return machineId == null && machineName == null;
        }

        /** Medan yang dikirim, apa adanya, untuk cap Idempotency-Key. */
        Map<String, Object> fields() {
            Map<String, Object> fields = new TreeMap<>();
            if (robotId != null) fields.put("robotId", robotId.toString());
            if (robotName != null) fields.put("robotName", robotName);
            if (machineId != null) fields.put("machineId", machineId.toString());
            if (machineName != null) fields.put("machineName", machineName);
            return fields;
        }

        /**
         * Baris robot sasaran yang dipilih dari {@code targets} (robot Unattended
         * folder proses), atau null untuk robot mana pun. Hanya mesin = baris
         * pertama di mesin itu; nama robotnya tidak dipakai pemanggil.
         */
        Map<String, Object> resolve(List<Map<String, Object>> targets) {
            Map<String, Object> robot = null;

            if (!robotless()) {
                robot = targets.stream().filter(t -> matches(t, "robotId", robotId, "robotName", robotName))
                        .findFirst().orElseThrow(() -> ApiException.conflict("Robot itu bukan robot Unattended"
                                + " (Robot Agent) di folder proses ini, atau mesinnya belum terdaftar dan aktif di folder itu.")
                                .withCode("RobotNotInFolder"));
            }

            if (machineless()) return robot;

            List<Map<String, Object>> onMachine = targets.stream()
                    .filter(t -> matches(t, "machineId", machineId, "machineName", machineName)).toList();
            if (onMachine.isEmpty()) {
                throw ApiException.conflict("Mesin itu tidak terdaftar dan aktif di folder proses ini, atau belum punya"
                        + " robot Unattended di folder itu.").withCode("MachineNotInFolder");
            }
            if (robot != null && !onMachine.contains(robot)) {
                throw ApiException.badRequest("Robot '" + robot.get("robotName") + "' tidak berada di mesin '"
                        + onMachine.getFirst().get("machineName") + "'.").withCode("RobotMachineMismatch");
            }
            return robot != null ? robot : onMachine.getFirst();
        }

        private static boolean matches(Map<String, Object> row, String idKey, UUID id, String nameKey, String name) {
            return id != null ? id.toString().equals(row.get(idKey))
                    : name.equalsIgnoreCase((String) row.get(nameKey));
        }

        private static UUID idField(Map<String, Object> body, String field) {
            Object value = body.get(field);
            if (value == null || value instanceof String text && text.isBlank()) return null;
            UUID id = value instanceof String text ? Uuids.parseOrNull(text.trim()) : null;
            if (id == null) throw ApiException.badRequest(field + " bukan Id yang sah.").withCode("InvalidRequest");
            return id;
        }

        private static String nameField(Map<String, Object> body, String field) {
            Object value = body.get(field);
            if (value == null) return null;
            if (!(value instanceof String text)) {
                throw ApiException.badRequest(field + " harus teks.").withCode("InvalidRequest");
            }
            return text.isBlank() ? null : text.trim();
        }
    }

    // ----------------------------------------------------------------- bantu

    private Map<String, Object> requireJob(ExternalAppContext app, UUID jobId) {
        if (jobId == null) throw ApiException.notFound(JOB_NOT_FOUND).withCode("JobNotFound");
        return repository.findJob(app.tenantId(), app.appId(), jobId).map(ExternalJobService::jobView)
                .orElseThrow(() -> ApiException.notFound(JOB_NOT_FOUND).withCode("JobNotFound"));
    }

    /** Bentuk job di API eksternal; ringkasan galatnya hanya kode, bukan pesan workflow. */
    static Map<String, Object> jobView(Map<String, Object> row) {
        String state = (String) row.get("state");
        String status = statusOf(state);

        Map<String, Object> job = new LinkedHashMap<>();
        job.put("jobId", row.get("id"));
        job.put("status", status);
        job.put("state", state);
        job.put("processId", row.get("processId"));
        job.put("processName", row.get("processName"));
        job.put("folderId", row.get("folderId"));
        // Robot/mesin yang diminta selama menunggu; yang benar-benar menjalankan sesudah diambil.
        job.put("robotName", row.get("robotName"));
        job.put("machineName", row.get("machineName"));
        job.put("createdAt", row.get("createdAt"));
        job.put("startedAt", row.get("startedAt"));
        job.put("endedAt", row.get("endedAt"));
        job.put("terminal", "Successful".equals(status) || "Faulted".equals(status) || "Stopped".equals(status));
        job.put("error", "Faulted".equals(status)
                ? Map.of("code", row.get("errorCode") == null ? "JobFaulted" : row.get("errorCode"),
                        "summary", "Job gagal. Rinciannya ada di Open Orchestrator.")
                : null);
        return job;
    }

    static String statusOf(String state) {
        return STATUS_STATES.entrySet().stream().filter(e -> e.getValue().contains(state)).map(Map.Entry::getKey)
                .findFirst().orElse("Pending");
    }

    private Map<String, Object> processView(ExternalAppContext app, Map<String, Object> row) {
        Map<String, Object> process = new LinkedHashMap<>();
        process.put("processId", row.get("id"));
        process.put("name", row.get("name"));
        process.put("folderId", row.get("folderId"));
        process.put("folderName", row.get("folderName"));
        process.put("description", row.get("description"));
        process.put("packageVersion", row.get("packageVersion"));
        process.put("deployable", row.get("deployable"));

        List<ProcessArguments.Argument> schema = argumentsOf(app, row);
        process.put("inputArguments", schema == null ? null : schema.stream()
                .filter(a -> !"Out".equals(a.direction()))
                .map(a -> Map.of("name", a.name(), "direction", a.direction(), "type", a.type())).toList());
        return process;
    }

    private List<ProcessArguments.Argument> argumentsOf(ExternalAppContext app, Map<String, Object> process) {
        String name = (String) process.get("packageName");
        String version = (String) process.get("packageVersion");
        String entryPoint = (String) process.get("entryPoint");
        if (name == null || version == null || entryPoint == null) return null;

        String cacheKey = app.tenantId() + "|" + name.toLowerCase(Locale.ROOT) + "|" + version + "|" + entryPoint;
        List<ProcessArguments.Argument> cached = argumentCache.get(cacheKey);
        if (cached != null) return cached;

        List<ProcessArguments.Argument> read = ProcessArguments.read(
                packageRepository.findContent(app.tenantId(), name, version).orElse(null), entryPoint);
        if (read != null) argumentCache.put(cacheKey, read);
        return read;
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> inputOf(Object value) {
        if (value == null) return Map.of();
        if (!(value instanceof Map<?, ?> map)) {
            throw ApiException.badRequest("inputArguments harus berupa objek JSON.").withCode("InvalidArguments");
        }
        return (Map<String, Object>) map;
    }

    private static String toJson(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw ApiException.badRequest("inputArguments tidak bisa dibaca.").withCode("InvalidArguments");
        }
    }

    private static UUID optionalUuid(String text, String field) {
        if (text == null || text.isBlank()) return null;
        UUID id = Uuids.parseOrNull(text.trim());
        if (id == null) throw ApiException.badRequest(field + " bukan Id yang sah.").withCode("InvalidRequest");
        return id;
    }

    private static Instant optionalInstant(String text, String field) {
        if (text == null || text.isBlank()) return null;
        try {
            return Instant.parse(text.trim());
        } catch (DateTimeParseException e) {
            throw ApiException.badRequest(field + " harus waktu ISO-8601 UTC, mis. 2026-12-01T00:00:00Z.")
                    .withCode("InvalidRequest");
        }
    }

    private static int optionalInt(String text, int defaultValue, String field) {
        if (text == null || text.isBlank()) return defaultValue;
        try {
            return Integer.parseInt(text.trim());
        } catch (NumberFormatException e) {
            throw ApiException.badRequest(field + " harus bilangan bulat.").withCode("InvalidRequest");
        }
    }

    /** Daftar status yang dikenal, untuk dokumentasi dan uji. */
    static List<String> statuses() {
        return new ArrayList<>(new TreeMap<>(STATUS_STATES).keySet());
    }
}
