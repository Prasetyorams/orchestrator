package id.jakforge.openorchestrator.controller;

import id.jakforge.openorchestrator.security.OpenOrchestratorPrincipal;
import id.jakforge.openorchestrator.service.AgentUpdateService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.util.Map;

/**
 * Pembaruan otomatis Robot Agent dari dasbor (V26): pemasang per versi, versi
 * sasaran penyewa, dan patokan per mesin. Izinnya izin mesin (machines.*).
 */
@RestController
@RequestMapping("/api/agent-updates")
@RequiredArgsConstructor
public class AgentUpdateController {

    private final AgentUpdateService agentUpdateService;

    @GetMapping
    public Map<String, Object> overview(@AuthenticationPrincipal OpenOrchestratorPrincipal principal) {
        return agentUpdateService.overview(principal);
    }

    /**
     * Unggah pemasang: badannya isi .exe apa adanya (bukan multipart), supaya
     * ratusan MB bisa dialirkan ke berkas tanpa batas unggahan multipart.
     */
    @PostMapping
    public Map<String, Object> upload(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                      @RequestParam("version") String version,
                                      @RequestParam(value = "fileName", required = false) String fileName,
                                      @RequestParam(value = "releaseNotes", required = false) String releaseNotes,
                                      HttpServletRequest request) throws IOException {
        return agentUpdateService.upload(principal, version, fileName, releaseNotes, request.getInputStream());
    }

    /** {@code {"version": "1.1.0" | null, "force": false}} */
    @PutMapping("/target")
    public Map<String, Object> setTarget(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                         @RequestBody Map<String, Object> body) {
        agentUpdateService.setTenantTarget(principal, body);
        return Map.of("ok", true);
    }

    /** {@code {"version": null (ikut penyewa) | "none" | "1.1.0", "force": false}} */
    @PutMapping("/machines/{name}")
    public Map<String, Object> setMachine(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                          @PathVariable String name, @RequestBody Map<String, Object> body) {
        agentUpdateService.setMachineTarget(principal, name, body);
        return Map.of("ok", true);
    }

    @DeleteMapping("/{version}")
    public Map<String, Object> delete(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                      @PathVariable String version) {
        agentUpdateService.delete(principal, version);
        return Map.of("ok", true);
    }
}
