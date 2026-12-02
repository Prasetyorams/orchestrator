package id.jakforge.openorchestrator.controller;

import id.jakforge.openorchestrator.security.OpenOrchestratorPrincipal;
import id.jakforge.openorchestrator.service.ExternalAppService;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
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

import java.util.List;
import java.util.Map;

/**
 * Aplikasi eksternal dari dasbor (V27), Tenant › Aplikasi Eksternal. Izinnya
 * externalApps.*; jawaban yang membawa client secret (buat, ganti secret)
 * tidak boleh disimpan cache.
 */
@RestController
@RequestMapping("/api/external-apps")
@RequiredArgsConstructor
public class ExternalAppController {

    private final ExternalAppService externalAppService;

    @GetMapping
    public List<Map<String, Object>> list(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                          @RequestParam(required = false) String search,
                                          @RequestParam(required = false) String status) {
        return externalAppService.list(principal, search, status);
    }

    @GetMapping("/settings")
    public Map<String, Object> settings() {
        return externalAppService.settings();
    }

    @GetMapping("/catalog")
    public Map<String, Object> catalog(@AuthenticationPrincipal OpenOrchestratorPrincipal principal) {
        return externalAppService.catalog(principal);
    }

    @GetMapping("/{id}")
    public Map<String, Object> details(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                       @PathVariable String id) {
        return externalAppService.details(principal, id);
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> create(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                      @RequestBody Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(externalAppService.create(principal, body));
    }

    @PutMapping("/{id}")
    public Map<String, Object> update(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                      @PathVariable String id, @RequestBody Map<String, Object> body) {
        return externalAppService.update(principal, id, body);
    }

    @PostMapping("/{id}/activate")
    public Map<String, Object> activate(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                        @PathVariable String id) {
        return externalAppService.setActive(principal, id, true);
    }

    @PostMapping("/{id}/deactivate")
    public Map<String, Object> deactivate(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                          @PathVariable String id) {
        return externalAppService.setActive(principal, id, false);
    }

    @PostMapping("/{id}/secret")
    public ResponseEntity<Map<String, Object>> regenerateSecret(
            @AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String id,
            @RequestBody(required = false) Map<String, Object> body) {
        return ResponseEntity.ok().cacheControl(CacheControl.noStore())
                .body(externalAppService.regenerateSecret(principal, id, body));
    }

    @DeleteMapping("/{id}")
    public Map<String, Object> delete(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                      @PathVariable String id) {
        externalAppService.delete(principal, id);
        return Map.of("ok", true);
    }
}
