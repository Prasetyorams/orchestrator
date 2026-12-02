package id.jakforge.openorchestrator.controller;

import id.jakforge.openorchestrator.common.RequestBodies;
import id.jakforge.openorchestrator.dto.request.AgentHeartbeatRequest;
import id.jakforge.openorchestrator.dto.request.AgentLoginRequest;
import id.jakforge.openorchestrator.dto.request.AgentStateReport;
import id.jakforge.openorchestrator.dto.request.LogBatchRequest;
import id.jakforge.openorchestrator.dto.response.AgentHeartbeatResponse;
import id.jakforge.openorchestrator.dto.response.AgentLoginResponse;
import id.jakforge.openorchestrator.dto.response.AgentStateResponse;
import id.jakforge.openorchestrator.dto.response.LogWriteResponse;
import id.jakforge.openorchestrator.dto.response.WindowsCredentialResponse;
import id.jakforge.openorchestrator.security.OpenOrchestratorPrincipal;
import id.jakforge.openorchestrator.service.AgentAuthService;
import id.jakforge.openorchestrator.service.AgentService;
import id.jakforge.openorchestrator.service.AgentUpdateService;
import id.jakforge.openorchestrator.service.LibraryService;
import lombok.RequiredArgsConstructor;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.util.Map;

/**
 * Robot Agent unattended — kontrak v2 (ROBOT-API.md bagian 2).
 *
 * <p>Badan permintaan dibaca longgar seperti endpoint robot v1: agent yang
 * lebih baru boleh mengirim medan yang belum dikenal di sini.
 *
 * <p>Semua endpoint kecuali login hanya menerima token agent; yang memeriksanya
 * PermissionInterceptor (Access.AGENT), termasuk apakah machine key-nya masih
 * berlaku.
 */
@RestController
@RequestMapping("/api/agent")
@RequiredArgsConstructor
public class AgentController {

    private final AgentAuthService agentAuthService;
    private final AgentService agentService;
    private final LibraryService libraryService;
    private final AgentUpdateService agentUpdateService;

    /** Tukar machine key dengan token satu jam, beserta robot dan setelan mesinnya. */
    @PostMapping("/login")
    public ResponseEntity<AgentLoginResponse> login(@RequestBody(required = false) Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(agentAuthService.login(AgentLoginRequest.fromBody(body)));
    }

    @PostMapping("/heartbeat")
    public AgentHeartbeatResponse heartbeat(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                            @RequestBody(required = false) Map<String, Object> body) {
        return agentService.heartbeat(principal, AgentHeartbeatRequest.fromBody(body));
    }

    /** 200 {@code {"job": {...}}}, atau 204 kalau tidak ada job untuk robot itu sekarang. */
    @PostMapping("/jobs/claim")
    public ResponseEntity<Map<String, Object>> claim(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                     @RequestBody(required = false) Map<String, Object> body) {
        return agentService.claim(principal, RequestBodies.trimmedText(body, "robotId"))
                .map(job -> ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(Map.<String, Object>of("job", job)))
                .orElseGet(() -> ResponseEntity.noContent().build());
    }

    @PostMapping("/jobs/{id}/state")
    public AgentStateResponse reportState(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                          @PathVariable String id,
                                          @RequestBody(required = false) Map<String, Object> body) {
        return agentService.reportState(principal, id, AgentStateReport.fromBody(body));
    }

    /** POST, bukan GET: jawaban berisi sandi tidak boleh tersimpan di cache atau log proxy. */
    @PostMapping("/jobs/{id}/windows-credential")
    public ResponseEntity<WindowsCredentialResponse> windowsCredential(
            @AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(agentService.windowsCredential(principal, id));
    }

    @PostMapping("/logs")
    public LogWriteResponse writeLogs(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                      @RequestBody(required = false) Map<String, Object> body) {
        return agentService.writeLogs(principal, LogBatchRequest.fromBody(body));
    }

    /**
     * Unduh library (V20) yang diberikan ke job yang sedang dipegang mesin ini
     * — {@code libraries[].url} di jawaban klaim. Robot mencocokkan SHA-256-nya
     * sebelum menaruh DLL-nya di folder extensions.
     *
     * <p>Juga paket activity dari feed (V24) yang dibutuhkan job itu: lewat
     * alamat yang sama, atau {@code /api/agent/activities/...} (kemampuan
     * {@code agent.activityFeed}).
     */
    @GetMapping({"/libraries/{name}/{version}/content", "/activities/{name}/{version}/content"})
    public ResponseEntity<byte[]> libraryContent(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                 @PathVariable String name, @PathVariable String version) {
        return DownloadResponses.attachment(libraryService.getContentForAgent(principal, name, version));
    }

    /** Jadwal yang bisa jalan di mesin ini; {@code {"triggers": []}} kalau tidak ada. */
    @GetMapping("/triggers")
    public Map<String, Object> triggers(@AuthenticationPrincipal OpenOrchestratorPrincipal principal) {
        return agentService.triggers(principal);
    }

    // -----------------------------------------------------------------
    // Pembaruan otomatis (V26)
    // -----------------------------------------------------------------

    /**
     * Pemasang versi sasaran mesin ini — {@code agentUpdate.url} di jawaban
     * denyut. Dialirkan dari berkasnya; agent mencocokkan ukuran dan SHA-256.
     */
    @GetMapping("/updates/{version}/content")
    public ResponseEntity<Resource> updateContent(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                  @PathVariable String version) {
        AgentUpdateService.AgentUpdateFile file = agentUpdateService.contentForAgent(principal, version);

        return ResponseEntity.ok()
                .contentType(MediaType.APPLICATION_OCTET_STREAM)
                .contentLength(file.sizeBytes())
                .header(HttpHeaders.CONTENT_DISPOSITION,
                        ContentDisposition.attachment().filename(file.fileName()).build().toString())
                .header("X-Content-SHA256", file.sha256())
                .cacheControl(CacheControl.noStore())
                .body(new FileSystemResource(file.path()));
    }

    /** Keadaan pembaruan dari agent: DOWNLOADING … SUCCEEDED/FAILED. */
    @PostMapping("/update-status")
    public Map<String, Object> updateStatus(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                            @RequestBody Map<String, Object> body) {
        agentUpdateService.reportStatus(principal, body);
        return Map.of("ok", true);
    }

    @PostMapping(value = "/jobs/{id}/attachments", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> addAttachment(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                             @PathVariable String id,
                                             @RequestParam("file") MultipartFile file,
                                             @RequestParam(value = "kind", required = false) String kind)
            throws IOException {
        return agentService.addAttachment(principal, id, kind, file.getOriginalFilename(), file.getBytes());
    }
}
