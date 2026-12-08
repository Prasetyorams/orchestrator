package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.request.RegisterLocalRunRequest;
import com.openorchestrator.dto.response.LocalRunJobResponse;
import com.openorchestrator.model.JobState;
import com.openorchestrator.model.LogLevel;
import com.openorchestrator.model.RunTriggers;
import com.openorchestrator.repository.JobRepository;
import com.openorchestrator.repository.LogRepository;
import com.openorchestrator.repository.RobotRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Jalan lokal Open Assistant sebagai job (V39, {@code POST /api/jobs/local}).
 *
 * <p>Tombol Play — dan jadwal lokal — di Open Assistant menjalankan automasi
 * di PC itu sendiri, tanpa job dari Orchestrator. Dulu yang sampai ke sini
 * hanya denyut {@code busyLocal} dan baris catatan, jadi menu Jobs kosong
 * walaupun robotnya bekerja. Kini robot mendaftarkan jalan itu: job-nya
 * langsung RUNNING di robot itu (tidak pernah diambil klaim), lalu robot
 * melaporkan akhirnya lewat {@code POST /api/jobs/{id}/state} seperti job
 * biasa — dan Hentikan, Matikan, Jeda dari dasbor sampai lewat jawaban denyut.
 *
 * <p>Izinnya sama dengan klaim dan laporan v1 (jobs.update). Prosesnya harus
 * ada di Orchestrator: jalan dari paket yang tidak pernah diterbitkan tidak
 * punya folder, dan dijawab 404 {@code ProcessNotFound} — robot lalu tetap
 * menjalankannya lokal seperti sebelumnya.
 */
@Service
@RequiredArgsConstructor
public class LocalRunJobService {

    static final String SOURCE_MANUAL = "Assistant";
    static final String SOURCE_LOCAL_SCHEDULE = "AssistantSchedule";

    static final String ROBOT_NOT_FOUND = "RobotNotFound";
    static final String PROCESS_NOT_FOUND = "ProcessNotFound";

    static final int MAX_LOCAL_RUN_ID = 64;
    static final Pattern LOCAL_RUN_ID = Pattern.compile("[A-Za-z0-9._:-]{1," + MAX_LOCAL_RUN_ID + "}");
    static final int MAX_NAME = 200;

    private final JobRepository jobRepository;
    private final RobotRepository robotRepository;
    private final ProcessService processService;
    private final FolderAccessService folderAccessService;
    private final LogRepository logRepository;

    @Transactional
    public LocalRunJobResponse register(OpenOrchestratorPrincipal principal, RegisterLocalRunRequest request) {
        UUID tenantId = principal.tenantId();

        String robot = request.robot();
        String processName = request.processName();

        if (robot == null) throw ApiException.badRequest("robot wajib diisi.");
        if (processName == null) throw ApiException.badRequest("processName wajib diisi.");
        if (request.machineName() != null && request.machineName().length() > MAX_NAME) {
            throw ApiException.badRequest("machineName paling panjang " + MAX_NAME + " karakter.");
        }
        if (request.packageVersion() != null && request.packageVersion().length() > MAX_NAME) {
            throw ApiException.badRequest("packageVersion paling panjang " + MAX_NAME + " karakter.");
        }

        String source = sourceOf(request.trigger());

        String localRunId = request.localRunId();
        if (localRunId != null && !LOCAL_RUN_ID.matcher(localRunId).matches()) {
            throw ApiException.badRequest("localRunId harus 1–" + MAX_LOCAL_RUN_ID
                    + " karakter huruf, angka, titik, titik dua, garis bawah, atau tanda hubung.");
        }

        if (robotRepository.findIdByName(tenantId, robot).isEmpty()) {
            throw ApiException.notFound("Robot '" + robot + "' belum dikenal. Kirim denyut lebih dulu.")
                    .withCode(ROBOT_NOT_FOUND);
        }

        // Kiriman ulang: job yang sudah ada, bukan job kedua.
        if (localRunId != null) {
            Map<String, Object> existing = jobRepository.findByLocalRunId(tenantId, robot, localRunId).orElse(null);
            if (existing != null) return response(existing, false);
        }

        UUID requestedFolder = folderAccessService.resolveFolderFilter(principal, request.folderId());
        UUID folder = processService.resolveProcessFolder(tenantId, processName, requestedFolder);

        if (folder == null) {
            throw ApiException.notFound(requestedFolder == null
                    ? "Proses '" + processName + "' tidak ada di Orchestrator; jalankan lokal tanpa job."
                    : "Proses '" + processName + "' tidak ada di folder ini; jalankan lokal tanpa job.")
                    .withCode(PROCESS_NOT_FOUND);
        }

        Map<String, Object> plan = jobRepository.findExecutionPlan(tenantId, folder, processName).orElseGet(HashMap::new);
        String currentVersion = (String) plan.get("packageVersion");
        String version = request.packageVersion() != null ? request.packageVersion() : currentVersion;

        // Sidik hanya untuk versi yang memang dimiliki Orchestrator; versi lain
        // (salinan lama di PC itu) dicatat tanpa sidik.
        String sha256 = Objects.equals(version, currentVersion) ? (String) plan.get("sha256") : null;

        UUID jobId = UUID.randomUUID();
        String info = "Dijalankan dari Open Assistant.";

        int written = jobRepository.insertLocalRun(new JobRepository.LocalRunJob(jobId, tenantId, folder, processName,
                robot, request.machineName(), source, processService.findPriority(tenantId, folder, processName), info,
                (String) plan.get("packageName"), version, sha256, localRunId));

        if (written == 0) {
            // Kiriman yang sama tiba bersamaan: yang lain sudah menulisnya.
            return response(jobRepository.findByLocalRunId(tenantId, robot, localRunId)
                    .orElseThrow(() -> ApiException.conflict("Jalan lokal ini sedang didaftarkan; kirim ulang.")), false);
        }

        logRepository.insertJobEntry(tenantId, LogLevel.INFO,
                (SOURCE_LOCAL_SCHEDULE.equals(source) ? "Dijalankan jadwal lokal Open Assistant" : "Dijalankan dari Open Assistant")
                        + " di robot " + robot + ".",
                robot, processName, jobId);

        return new LocalRunJobResponse(jobId.toString(), JobState.RUNNING.name(), processName, folder.toString(), source,
                true);
    }

    /** Pemicu jalan lokal → sumber job. Kosong = Play (manual); yang lain ditolak. */
    static String sourceOf(String trigger) {
        if (trigger == null) return SOURCE_MANUAL;

        String local = RunTriggers.normalizeLocal(trigger);
        if (RunTriggers.MANUAL.equals(local)) return SOURCE_MANUAL;
        if (RunTriggers.LOCAL_SCHEDULE.equals(local)) return SOURCE_LOCAL_SCHEDULE;

        throw ApiException.badRequest("trigger harus manual atau local-schedule.");
    }

    private static LocalRunJobResponse response(Map<String, Object> job, boolean created) {
        return new LocalRunJobResponse(String.valueOf(job.get("id")), (String) job.get("state"),
                (String) job.get("processName"), job.get("folderId") == null ? null : String.valueOf(job.get("folderId")),
                (String) job.get("source"), created);
    }
}
