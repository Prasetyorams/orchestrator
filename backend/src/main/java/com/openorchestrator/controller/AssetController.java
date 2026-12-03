package com.openorchestrator.controller;

import com.openorchestrator.dto.request.MoveToFolderRequest;
import com.openorchestrator.dto.request.SaveAssetRequest;
import com.openorchestrator.dto.response.OkResponse;
import com.openorchestrator.dto.response.SaveResponse;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.service.AssetService;
import jakarta.validation.Valid;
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

import java.util.List;
import java.util.Map;

/** Aset, termasuk kredensial (aset bertipe Credential). */
@RestController
@RequestMapping("/api/assets")
@RequiredArgsConstructor
public class AssetController {

    private final AssetService assetService;

    /** Tanpa {@code folderId}: aset di semua folder yang boleh dibuka. */
    @GetMapping
    public List<Map<String, Object>> findAll(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                             @RequestParam(required = false) String folderId) {
        return assetService.findAll(principal, folderId);
    }

    @PostMapping
    public SaveResponse save(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                             @Valid @RequestBody SaveAssetRequest request) {
        return assetService.save(principal, request);
    }

    /**
     * {@code ?folderId=} adalah folder ASAL dan {@code folderId} di badan folder
     * TUJUAN — sama seperti proses.
     */
    @PutMapping("/{name}/folder")
    public OkResponse moveToFolder(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String name,
                                   @RequestParam(required = false) String folderId,
                                   @Valid @RequestBody MoveToFolderRequest request) {
        assetService.moveToFolder(principal, name, folderId, request);

        return OkResponse.success();
    }

    /**
     * Dipanggil activity Get Asset; rahasia dibuka di sini saja. Nama aset unik
     * per folder: {@code ?folderId=} menyebut yang mana.
     */
    @GetMapping("/{name}/value")
    public Map<String, Object> getValue(@AuthenticationPrincipal OpenOrchestratorPrincipal principal,
                                        @PathVariable String name,
                                        @RequestParam(required = false) String folderId) {
        return assetService.getValue(principal, name, folderId);
    }

    @DeleteMapping("/{name}")
    public OkResponse delete(@AuthenticationPrincipal OpenOrchestratorPrincipal principal, @PathVariable String name,
                             @RequestParam(required = false) String folderId) {
        assetService.delete(principal, name, folderId);

        return OkResponse.success();
    }
}
