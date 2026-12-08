package com.openorchestrator.controller;

import com.openorchestrator.dto.response.SessionTimeoutSettingsResponse;
import com.openorchestrator.dto.response.SettingsResponse;
import com.openorchestrator.dto.response.StudioInstallerResponse;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.service.SessionSettingsService;
import com.openorchestrator.service.StudioInstallerService;
import com.openorchestrator.service.TenantService;
import lombok.RequiredArgsConstructor;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.Map;

/** Halaman Setelan: waktu server, zona tampilan, umur token, isi basis data, sesi dasbor (V18), dan tautan installer Studio (V37). */
@RestController
@RequestMapping("/api/settings")
@RequiredArgsConstructor
public class SettingsController {

    private final TenantService tenantService;
    private final SessionSettingsService sessionSettingsService;
    private final StudioInstallerService studioInstallerService;

    @GetMapping
    public SettingsResponse getSettings(@AuthenticationPrincipal OpenOrchestratorPrincipal principal) {
        return tenantService.getSettings(principal);
    }

    /** Batas waktu menganggur sesi dasbor penyewa ini (settings.read). */
    @GetMapping("/session-timeout")
    public SessionTimeoutSettingsResponse getSessionTimeout(@AuthenticationPrincipal OpenOrchestratorPrincipal principal) {
        return sessionSettingsService.get(principal);
    }

    /** Ubah batas waktu menganggur (settings.update); berlaku untuk semua sesi dasbor penyewa ini. */
    @PutMapping("/session-timeout")
    public SessionTimeoutSettingsResponse saveSessionTimeout(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                             @RequestBody(required = false) Map<String, Object> body) {
        return sessionSettingsService.update(principal, body);
    }

    /** Tautan unduh installer Open Studio (V37) — dibaca setiap pengguna yang sudah masuk. */
    @GetMapping("/studio-installer")
    public StudioInstallerResponse getStudioInstaller(@AuthenticationPrincipal OpenOrchestratorPrincipal principal) {
        return studioInstallerService.get(principal);
    }

    /** Ubah atau hapus tautan installer Open Studio (settings.update). */
    @PutMapping("/studio-installer")
    public StudioInstallerResponse saveStudioInstaller(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                                       @RequestBody(required = false) Map<String, Object> body) {
        return studioInstallerService.update(principal, body);
    }
}
