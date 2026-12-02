package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.common.ApiException;
import id.jakforge.openorchestrator.common.RequestBodies;
import id.jakforge.openorchestrator.common.Strings;
import id.jakforge.openorchestrator.model.Severity;
import id.jakforge.openorchestrator.repository.AgentUpdateRepository;
import id.jakforge.openorchestrator.repository.AgentUpdateRepository.Target;
import id.jakforge.openorchestrator.repository.AgentUpdateRepository.Update;
import id.jakforge.openorchestrator.repository.AlertRepository;
import id.jakforge.openorchestrator.security.OpenOrchestratorPrincipal;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.util.unit.DataSize;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.security.DigestOutputStream;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Pembaruan otomatis Robot Agent (V26), ala UiPath.
 *
 * <p>Admin mengunggah pemasang ({@code OpenStudioSetup.exe}) per versi, lalu
 * menetapkan versi sasaran untuk seluruh penyewa atau per mesin. Denyut agent
 * yang versinya lebih rendah (atau {@code force}) mendapat {@code agentUpdate};
 * agent mengunduhnya, menunggu job-nya selesai, memasang, lalu melaporkan
 * keadaannya ke {@code POST /api/agent/update-status}.
 *
 * <p>Isinya berkas di {@code openorchestrator.agent-updates.dir}, dialirkan
 * masuk dan keluar — tidak pernah dibaca utuh ke memori.
 */
@Slf4j
@Service
public class AgentUpdateService {

    static final Set<String> STATES = Set.of("DOWNLOADING", "VERIFYING", "PENDING_IDLE", "INSTALLING", "SUCCEEDED",
            "FAILED");
    static final int MAX_RELEASE_NOTES_LENGTH = 2000;
    private static final int MAX_MESSAGE_LENGTH = 400;
    private static final int MAX_ERROR_CODE_LENGTH = 60;
    private static final int MAX_UPDATE_ID_LENGTH = 100;
    private static final String ALERT_SOURCE = "agent-updates";

    private final AgentUpdateRepository repository;
    private final AlertRepository alertRepository;
    private final Path directory;
    private final long maxSizeBytes;

    public AgentUpdateService(AgentUpdateRepository repository, AlertRepository alertRepository,
                              @Value("${openorchestrator.agent-updates.dir:/data/agent-updates}") String directory,
                              @Value("${openorchestrator.agent-updates.max-size:1GB}") DataSize maxSize) {
        this.repository = repository;
        this.alertRepository = alertRepository;
        this.directory = Path.of(directory);
        this.maxSizeBytes = maxSize.toBytes();
    }

    // ----------------------------------------------------------------- dasbor

    /** Versi yang ada, sasaran penyewa, dan keadaan tiap mesin. */
    public Map<String, Object> overview(OpenOrchestratorPrincipal principal) {
        UUID tenantId = principal.tenantId();
        List<Map<String, Object>> versions = new ArrayList<>(repository.findAll(tenantId));
        versions.sort((a, b) -> PackageNaming.compare((String) b.get("version"), (String) a.get("version")));

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("target", repository.findTenantTarget(tenantId));
        result.put("versions", versions);
        result.put("machines", repository.findMachines(tenantId));
        return result;
    }

    /**
     * Unggah satu versi pemasang. Isinya dialirkan ke berkas sementara sambil
     * dihitung SHA-256-nya, baru dipindah ke tempatnya sesudah lolos periksa.
     */
    @Transactional
    public Map<String, Object> upload(OpenOrchestratorPrincipal principal, String versionText, String fileNameText,
                                      String releaseNotesText, InputStream content) {
        UUID tenantId = principal.tenantId();
        String version = Strings.trimToNull(versionText);
        if (!PackageNaming.isValidVersion(version)) {
            throw ApiException.badRequest("Versi Robot Agent tidak sah: '" + (version == null ? "" : version)
                    + "'. Bentuknya angka bertitik, mis. 1.1.0.");
        }
        String releaseNotes = Strings.trimToNull(releaseNotesText);
        if (releaseNotes != null && releaseNotes.length() > MAX_RELEASE_NOTES_LENGTH) {
            throw ApiException.badRequest("Catatan rilis paling panjang " + MAX_RELEASE_NOTES_LENGTH + " karakter.");
        }
        String fileName = fileNameOf(fileNameText);
        if (repository.find(tenantId, version).isPresent()) throw versionExists(version);

        UUID id = UUID.randomUUID();
        Path temporary;
        try {
            Files.createDirectories(directory);
            temporary = Files.createTempFile(directory, "unggah-", ".tmp");
        } catch (IOException e) {
            // Salah pasang di server (folder tidak ada atau tidak bisa ditulis), bukan salah berkasnya.
            log.error("Folder pemasang Robot Agent {} tidak bisa ditulis.", directory, e);
            throw ApiException.unavailable("Folder pemasang Robot Agent di server tidak bisa ditulis ("
                    + directory + "). Periksa OPENORCHESTRATOR_UPDATES_DIR.");
        }

        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] header = new byte[2];
            long size = copy(content, temporary, digest, header);

            if (size == 0) throw ApiException.badRequest("Berkas pemasang kosong.");
            if (header[0] != 'M' || header[1] != 'Z') {
                throw ApiException.badRequest("Berkas itu bukan pemasang Windows (.exe).");
            }

            String sha256 = HexFormat.of().formatHex(digest.digest());
            Files.move(temporary, fileOf(id), StandardCopyOption.ATOMIC_MOVE);
            temporary = null;

            try {
                repository.insert(id, tenantId, version, fileName, size, sha256, releaseNotes, principal.username());
            } catch (DuplicateKeyException e) {
                Files.deleteIfExists(fileOf(id));
                throw versionExists(version);
            }

            String publisher = principal.username() == null ? "?" : principal.username();
            alertRepository.insert(tenantId, Severity.Info, "Pemasang Robot Agent diunggah",
                    "Robot Agent " + version + " diunggah oleh " + publisher + ".", ALERT_SOURCE);

            Map<String, Object> result = new LinkedHashMap<>();
            result.put("ok", true);
            result.put("version", version);
            result.put("fileName", fileName);
            result.put("sizeBytes", size);
            result.put("sha256", sha256);
            return result;
        } catch (IOException e) {
            throw ApiException.badRequest("Pemasang tidak bisa disimpan: " + e.getMessage());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        } finally {
            if (temporary != null) {
                try {
                    Files.deleteIfExists(temporary);
                } catch (IOException ignored) {
                    // Berkas sementara yang tertinggal tidak dipakai siapa pun.
                }
            }
        }
    }

    /** Versi yang masih jadi sasaran (penyewa atau mesin) tidak boleh dihapus. */
    @Transactional
    public void delete(OpenOrchestratorPrincipal principal, String version) {
        UUID tenantId = principal.tenantId();
        Update update = repository.find(tenantId, version)
                .orElseThrow(() -> ApiException.notFound("Pemasang Robot Agent " + version + " tidak ada."));

        if (repository.isTargeted(tenantId, version)) {
            throw ApiException.conflict("Robot Agent " + version + " masih menjadi versi sasaran. Ganti sasarannya"
                    + " dulu.").withCode("AGENT_UPDATE_IN_USE");
        }

        repository.delete(tenantId, version);
        try {
            Files.deleteIfExists(fileOf(update.id()));
        } catch (IOException e) {
            log.warn("Berkas pemasang {} tidak bisa dihapus: {}", update.id(), e.getMessage());
        }
    }

    /** Sasaran seluruh penyewa; {@code version} kosong = berhenti memperbarui. */
    @Transactional
    public void setTenantTarget(OpenOrchestratorPrincipal principal, Map<String, Object> body) {
        UUID tenantId = principal.tenantId();
        String version = requireUploaded(tenantId, RequestBodies.trimmedText(body, "version"));
        repository.setTenantTarget(tenantId, version, Boolean.TRUE.equals(RequestBodies.valueOf(body, "force")));
    }

    /**
     * Patokan satu mesin: {@code version} kosong = ikut penyewa, {@code none}
     * = jangan diperbarui, selain itu versi yang sudah diunggah.
     */
    @Transactional
    public void setMachineTarget(OpenOrchestratorPrincipal principal, String machineName, Map<String, Object> body) {
        UUID tenantId = principal.tenantId();
        String version = RequestBodies.trimmedText(body, "version");

        if (version != null && !AgentUpdateRepository.MACHINE_NONE.equalsIgnoreCase(version)) {
            requireUploaded(tenantId, version);
        } else if (version != null) {
            version = AgentUpdateRepository.MACHINE_NONE;
        }

        if (repository.setMachineTarget(tenantId, machineName, version,
                Boolean.TRUE.equals(RequestBodies.valueOf(body, "force"))) == 0) {
            throw ApiException.notFound("Mesin '" + machineName + "' tidak ada.");
        }
    }

    // ----------------------------------------------------------------- agent

    /**
     * {@code agentUpdate} untuk jawaban denyut, atau null: tanpa sasaran,
     * sasaran yang sudah terpasang, atau lebih rendah tanpa {@code force}.
     *
     * @param agentVersion versi yang disebut denyut ini; null = yang terakhir tercatat
     */
    public Map<String, Object> forAgent(UUID tenantId, UUID machineId, String agentVersion) {
        Target target = repository.findTarget(machineId).orElse(null);
        if (target == null) return null;

        Resolved resolved = resolve(target);
        if (resolved == null) return null;

        String current = agentVersion != null ? agentVersion : target.agentVersion();
        int order = current == null ? 1 : PackageNaming.compare(resolved.version(), current);
        if (order == 0 || (order < 0 && !resolved.force())) return null;

        Update update = repository.find(tenantId, resolved.version()).orElse(null);
        if (update == null) return null;

        Map<String, Object> result = new LinkedHashMap<>();
        result.put("updateId", updateIdOf(update));
        result.put("targetVersion", update.version());
        result.put("url", "/api/agent/updates/" + update.version() + "/content");
        result.put("sha256", update.sha256());
        result.put("sizeBytes", update.sizeBytes());
        result.put("force", resolved.force());
        result.put("releaseNotes", update.releaseNotes());
        return result;
    }

    /** Berkas pemasang untuk agent — hanya versi yang memang jadi sasaran mesinnya. */
    public AgentUpdateFile contentForAgent(OpenOrchestratorPrincipal agent, String version) {
        Target target = repository.findTarget(agent.machineId()).orElse(null);
        Resolved resolved = target == null ? null : resolve(target);

        if (resolved == null || !resolved.version().equals(version)) {
            throw ApiException.forbidden("Robot Agent " + version + " bukan versi sasaran mesin ini.");
        }

        Update update = repository.find(agent.tenantId(), version)
                .orElseThrow(() -> ApiException.notFound("Pemasang Robot Agent " + version + " tidak ada."));
        Path file = fileOf(update.id());
        if (!Files.isRegularFile(file)) {
            throw ApiException.notFound("Berkas pemasang Robot Agent " + version + " tidak ada di server.");
        }

        return new AgentUpdateFile(file, update.fileName() == null ? "OpenStudioSetup.exe" : update.fileName(),
                update.sizeBytes(), update.sha256());
    }

    /** Laporan keadaan pembaruan dari agent; yang berhasil dan yang gagal juga menjadi peringatan. */
    @Transactional
    public void reportStatus(OpenOrchestratorPrincipal agent, Map<String, Object> body) {
        String state = RequestBodies.trimmedText(body, "state");
        state = state == null ? null : state.toUpperCase(Locale.ROOT);

        if (state == null || !STATES.contains(state)) {
            throw ApiException.badRequest("state harus salah satu dari: " + String.join(", ", STATES.stream().sorted().toList())
                    + ".");
        }

        String updateId = AgentService.truncate(RequestBodies.trimmedText(body, "updateId"), MAX_UPDATE_ID_LENGTH);
        String from = AgentService.truncate(RequestBodies.trimmedText(body, "fromVersion"), 64);
        String targetVersion = AgentService.truncate(RequestBodies.trimmedText(body, "targetVersion"), 64);
        String errorCode = AgentService.truncate(RequestBodies.trimmedText(body, "errorCode"), MAX_ERROR_CODE_LENGTH);
        String message = AgentService.truncate(RequestBodies.trimmedText(body, "message"), MAX_MESSAGE_LENGTH);

        repository.recordStatus(agent.machineId(), updateId, state, from, targetVersion, errorCode, message);

        String machine = agent.username();
        String text = "Pembaruan Robot Agent mesin " + machine + " " + (from == null ? "" : from + " ")
                + "→ " + (targetVersion == null ? "?" : targetVersion) + ": " + state
                + (errorCode == null ? "" : " (" + errorCode + ")") + (message == null ? "" : ". " + message);

        if ("FAILED".equals(state)) {
            alertRepository.insert(agent.tenantId(), Severity.Error, "Pembaruan Robot Agent gagal", text, ALERT_SOURCE);
        } else if ("SUCCEEDED".equals(state)) {
            alertRepository.insert(agent.tenantId(), Severity.Info, "Robot Agent diperbarui", text, ALERT_SOURCE);
        }
    }

    // ----------------------------------------------------------------- bantu

    /** Berkas pemasang untuk diunduh agent. */
    public record AgentUpdateFile(Path path, String fileName, long sizeBytes, String sha256) {
    }

    private record Resolved(String version, boolean force) {
    }

    /** Mesin menimpa penyewa; {@code none} = tidak diperbarui. */
    private static Resolved resolve(Target target) {
        if (target.machineVersion() != null) {
            return AgentUpdateRepository.MACHINE_NONE.equals(target.machineVersion()) ? null
                    : new Resolved(target.machineVersion(), target.machineForce());
        }
        return target.tenantVersion() == null ? null : new Resolved(target.tenantVersion(), target.tenantForce());
    }

    /** Tetap untuk satu berkas: agent membatasi percobaan per pembaruan yang sama. */
    private static String updateIdOf(Update update) {
        return "upd-" + update.version() + "-" + update.sha256().substring(0, 12);
    }

    private String requireUploaded(UUID tenantId, String version) {
        if (version == null) return null;
        if (repository.find(tenantId, version).isEmpty()) {
            throw ApiException.badRequest("Pemasang Robot Agent " + version + " belum diunggah.");
        }
        return version;
    }

    private Path fileOf(UUID id) {
        return directory.resolve(id + ".exe");
    }

    private long copy(InputStream in, Path target, MessageDigest digest, byte[] header) throws IOException {
        long total = 0;
        byte[] buffer = new byte[64 * 1024];

        try (OutputStream out = new DigestOutputStream(Files.newOutputStream(target), digest)) {
            int read;
            while ((read = in.read(buffer)) != -1) {
                for (int i = 0; i < read && total + i < header.length; i++) header[(int) total + i] = buffer[i];
                total += read;
                if (total > maxSizeBytes) {
                    throw ApiException.tooLarge("Pemasang lebih besar dari batas "
                            + DataSize.ofBytes(maxSizeBytes).toMegabytes() + " MB.");
                }
                out.write(buffer, 0, read);
            }
        }

        return total;
    }

    private static String fileNameOf(String text) {
        String name = Strings.trimToNull(text);
        if (name == null) return "OpenStudioSetup.exe";
        name = name.replace('\\', '/');
        name = name.substring(name.lastIndexOf('/') + 1);
        return name.length() > 255 ? name.substring(0, 255) : name;
    }

    private static ApiException versionExists(String version) {
        return ApiException.conflict("Pemasang Robot Agent " + version + " sudah ada. Naikkan versinya.")
                .withCode("AGENT_UPDATE_VERSION_EXISTS");
    }
}
