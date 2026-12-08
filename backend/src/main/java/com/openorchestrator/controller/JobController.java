package com.openorchestrator.controller;

import com.openorchestrator.dto.request.CreateJobRequest;
import com.openorchestrator.dto.request.RegisterLocalRunRequest;
import com.openorchestrator.dto.request.UpdateJobStateRequest;
import com.openorchestrator.dto.response.JobsCreatedResponse;
import com.openorchestrator.dto.response.LocalRunJobResponse;
import com.openorchestrator.dto.response.NextJobResponse;
import com.openorchestrator.dto.response.OkResponse;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.service.JobService;
import com.openorchestrator.service.LocalRunJobService;
import com.openorchestrator.service.StartJobOptionsService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Pekerjaan.
 *
 * <p>Controller di sini sengaja setipis mungkin: membaca permintaan, memanggil
 * service, mengembalikan hasilnya. Tidak ada SQL, tidak ada aturan bisnis,
 * tidak ada penanganan galat — galat dilempar service sebagai ApiException dan
 * diterjemahkan menjadi status HTTP oleh satu penangan bersama.
 *
 * <p>Membuat pekerjaan, mengambil yang berikutnya, dan melaporkan keadaannya
 * dipanggil Studio dan Open Assistant, jadi badannya dibaca longgar.
 */
@RestController
@RequestMapping("/api/jobs")
@RequiredArgsConstructor
public class JobController {

    private final JobService jobService;
    private final LocalRunJobService localRunJobService;

    /** Tanpa {@code folderId}: pekerjaan seluruh penyewa. */
    @GetMapping
    public List<Map<String, Object>> findAll(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                             @RequestParam(required = false) String state,
                                             @RequestParam(required = false) String process,
                                             @RequestParam(required = false) String folderId,
                                             @RequestParam(required = false) Integer limit) {
        return jobService.findAll(principal, state, process, folderId, limit);
    }

    /**
     * Dipetakan SEBELUM {@code /{id}}.
     *
     * <p>Spring memang memilih pola yang lebih spesifik lebih dulu, tapi
     * mengandalkan itu diam-diam membuat urutan penulisan menjadi penting tanpa
     * alasan yang terlihat. Ditulis di atas supaya niatnya jelas terbaca.
     */
    @GetMapping("/next")
    public NextJobResponse claimNext(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                     @RequestParam(required = false) String robot) {
        return jobService.claimNext(principal, robot);
    }

    /** Pilihan Execution settings Start Job untuk satu folder. Dipetakan sebelum {@code /{id}}, sama seperti /next. */
    @GetMapping("/start-options")
    public StartJobOptionsService.StartOptions startOptions(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                            @RequestParam(required = false) String folderId) {
        return jobService.startOptions(principal, folderId);
    }

    @GetMapping("/{id}")
    public Map<String, Object> findById(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                        @PathVariable String id) {
        return jobService.findById(principal, id);
    }

    @PostMapping
    public JobsCreatedResponse create(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                  @RequestBody(required = false) Map<String, Object> body) {
        return jobService.create(principal, CreateJobRequest.fromBody(body));
    }

    /**
     * Jalan lokal Open Assistant didaftarkan sebagai job (V39): 201 untuk yang
     * baru, 200 untuk kiriman ulang dengan {@code localRunId} yang sama.
     */
    @PostMapping("/local")
    public ResponseEntity<LocalRunJobResponse> registerLocalRun(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                                @RequestBody(required = false) Map<String, Object> body) {
        LocalRunJobResponse job = localRunJobService.register(principal, RegisterLocalRunRequest.fromBody(body));
        return ResponseEntity.status(job.created() ? HttpStatus.CREATED : HttpStatus.OK).body(job);
    }

    @PostMapping("/{id}/state")
    public OkResponse updateState(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id,
                                  @RequestBody(required = false) Map<String, Object> body) {
        jobService.updateState(principal, id, UpdateJobStateRequest.fromBody(body));

        return OkResponse.success();
    }

    @PostMapping("/{id}/stop")
    public OkResponse requestStop(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id) {
        jobService.requestStop(principal, id);

        return OkResponse.success();
    }

    @PostMapping("/{id}/kill")
    public OkResponse requestKill(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id) {
        jobService.requestKill(principal, id);

        return OkResponse.success();
    }

    @PostMapping("/{id}/pause")
    public OkResponse requestPause(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id) {
        jobService.requestPause(principal, id);

        return OkResponse.success();
    }

    @PostMapping("/{id}/resume")
    public OkResponse requestResume(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id) {
        jobService.requestResume(principal, id);

        return OkResponse.success();
    }

    /** Job BARU dengan konfigurasi job ini; job ini sendiri tidak diubah. */
    @PostMapping("/{id}/restart")
    public JobsCreatedResponse restart(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                       @PathVariable String id) {
        return jobService.restart(principal, id);
    }

    /** Lampiran job dari Robot Agent — screenshot saat gagal. */
    @GetMapping("/{id}/attachments")
    public List<Map<String, Object>> findAttachments(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                     @PathVariable String id) {
        return jobService.findAttachments(principal, id);
    }

    @GetMapping("/{id}/attachments/{attachmentId}/content")
    public ResponseEntity<byte[]> downloadAttachment(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                     @PathVariable String id, @PathVariable String attachmentId) {
        return DownloadResponses.inline(jobService.getAttachment(principal, id, attachmentId));
    }

    @DeleteMapping("/{id}")
    public OkResponse delete(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id) {
        jobService.delete(principal, id);

        return OkResponse.success();
    }
}
