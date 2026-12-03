package com.openorchestrator.controller;

import com.openorchestrator.dto.request.SaveCredentialRequest;
import com.openorchestrator.dto.response.CredentialValueResponse;
import com.openorchestrator.dto.response.OkResponse;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.service.AssetService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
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
 * Jalur kredensial lama.
 *
 * <p>Sejak V3 kredensial adalah aset bertipe Credential; jalur ini tetap ada
 * untuk activity Get Credential dan klien lama, dan bekerja pada aset yang
 * sama dengan yang tampil di halaman Aset.
 */
@RestController
@RequestMapping("/api/credentials")
@RequiredArgsConstructor
public class CredentialController {

    private final AssetService assetService;

    @GetMapping
    public List<Map<String, Object>> findAll(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                             @RequestParam(required = false) String folderId) {
        return assetService.findCredentials(principal, folderId);
    }

    @PostMapping
    public OkResponse save(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                           @Valid @RequestBody SaveCredentialRequest request) {
        assetService.saveCredential(principal, request);

        return OkResponse.success();
    }

    /** Dipanggil activity Get Credential; {@code ?folderId=} sama seperti di Get Asset. */
    @GetMapping("/{name}/value")
    public CredentialValueResponse getValue(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                            @PathVariable String name,
                                            @RequestParam(required = false) String folderId) {
        return assetService.getCredentialValue(principal, name, folderId);
    }

    @DeleteMapping("/{name}")
    public OkResponse delete(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String name,
                             @RequestParam(required = false) String folderId) {
        assetService.deleteCredential(principal, name, folderId);

        return OkResponse.success();
    }
}
