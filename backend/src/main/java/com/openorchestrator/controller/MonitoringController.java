package com.openorchestrator.controller;

import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.service.MonitoringService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/** Halaman Pemantauan sebuah folder. {@code interval}: 1h, 1d (bawaan), 7d, atau 30d. */
@RestController
@RequestMapping("/api/monitoring")
@RequiredArgsConstructor
public class MonitoringController {

    private final MonitoringService monitoringService;

    @GetMapping("/overview")
    public Map<String, Object> getOverview(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                           @RequestParam String folderId) {
        return monitoringService.getOverview(principal, folderId);
    }

    @GetMapping("/machines")
    public List<Map<String, Object>> getMachines(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                 @RequestParam String folderId,
                                                 @RequestParam(defaultValue = "false") boolean includeSubfolders) {
        return monitoringService.getMachines(principal, folderId, includeSubfolders);
    }

    @GetMapping("/processes")
    public Map<String, Object> getProcesses(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                            @RequestParam String folderId,
                                            @RequestParam(defaultValue = "false") boolean includeSubfolders,
                                            @RequestParam(required = false) String interval) {
        return monitoringService.getProcesses(principal, folderId, includeSubfolders, interval);
    }

    @GetMapping("/queues")
    public Map<String, Object> getQueues(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                         @RequestParam String folderId,
                                         @RequestParam(defaultValue = "false") boolean includeSubfolders,
                                         @RequestParam(required = false) String interval) {
        return monitoringService.getQueues(principal, folderId, includeSubfolders, interval);
    }

    @GetMapping("/queue-sla")
    public List<Map<String, Object>> getQueueSla(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                 @RequestParam String folderId,
                                                 @RequestParam(defaultValue = "false") boolean includeSubfolders) {
        return monitoringService.getQueueSla(principal, folderId, includeSubfolders);
    }
}
