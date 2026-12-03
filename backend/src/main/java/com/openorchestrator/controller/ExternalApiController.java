package com.openorchestrator.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.openorchestrator.audit.ExternalApiAuditInterceptor;
import com.openorchestrator.common.ApiException;
import com.openorchestrator.security.ExternalAppContext;
import com.openorchestrator.service.ExternalJobService;
import com.openorchestrator.service.ExternalResourceService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.util.List;
import java.util.Map;

/**
 * API untuk aplikasi eksternal (V27), {@code /api/external/v1}. Autentikasi dan
 * scope sudah diperiksa PermissionInterceptor (Access.EXTERNAL) sebelum sampai
 * ke sini; batasan folder dan proses diperiksa layanannya di setiap panggilan.
 */
@RestController
@RequestMapping("/api/external/v1")
@RequiredArgsConstructor
public class ExternalApiController {

    /** Badan POST job paling besar; inputArguments sendiri dibatasi 64 KB. */
    static final int MAX_BODY_BYTES = 128 * 1024;
    private static final TypeReference<Map<String, Object>> MAP = new TypeReference<>() {
    };

    private final ExternalJobService externalJobService;
    private final ExternalResourceService externalResourceService;
    private final ObjectMapper objectMapper;

    @GetMapping("/processes")
    public List<Map<String, Object>> processes(HttpServletRequest request) {
        return externalJobService.processes(ExternalAppContext.require(request));
    }

    @GetMapping("/processes/{id}")
    public Map<String, Object> process(HttpServletRequest request, @PathVariable String id) {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, id);
        return externalJobService.process(ExternalAppContext.require(request), id);
    }

    @GetMapping("/folders")
    public List<Map<String, Object>> folders(HttpServletRequest request) {
        return externalJobService.folders(ExternalAppContext.require(request));
    }

    /** 202 Accepted: job sudah diterima mesin eksekusi, belum tentu sudah berjalan. */
    @PostMapping("/jobs")
    public ResponseEntity<Map<String, Object>> createJob(HttpServletRequest request,
                                                         @RequestHeader(value = "Idempotency-Key", required = false)
                                                         String idempotencyKey) throws IOException {
        ExternalAppContext app = ExternalAppContext.require(request);
        ExternalJobService.Created created = externalJobService.createJob(app, readBody(request), idempotencyKey);
        String jobId = (String) created.job().get("jobId");
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, jobId);

        ResponseEntity.BodyBuilder response = ResponseEntity.status(HttpStatus.ACCEPTED)
                .location(URI.create("/api/external/v1/jobs/" + jobId));
        if (created.replayed()) response.header("Idempotent-Replayed", "true");
        return response.body(created.job());
    }

    @GetMapping("/jobs")
    public Map<String, Object> jobs(HttpServletRequest request, @RequestParam Map<String, String> query) {
        return externalJobService.jobs(ExternalAppContext.require(request), query);
    }

    @GetMapping("/jobs/{id}")
    public Map<String, Object> job(HttpServletRequest request, @PathVariable String id) {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, id);
        return externalJobService.job(ExternalAppContext.require(request), id);
    }

    /** 202: pembatalan diminta; job yang berjalan berhenti sesudah robotnya menerima perintahnya. */
    @PostMapping("/jobs/{id}/cancel")
    public ResponseEntity<Map<String, Object>> cancel(HttpServletRequest request, @PathVariable String id) {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, id);
        return ResponseEntity.status(HttpStatus.ACCEPTED)
                .body(externalJobService.cancel(ExternalAppContext.require(request), id));
    }

    // ----------------------------------------------------------------- pemicu (OR.Jobs)

    @GetMapping("/triggers")
    public List<Map<String, Object>> triggers(HttpServletRequest request) {
        return externalResourceService.triggers(ExternalAppContext.require(request));
    }

    @PostMapping("/triggers/{id}/enable")
    public Map<String, Object> enableTrigger(HttpServletRequest request, @PathVariable String id) {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, id);
        return externalResourceService.setTriggerEnabled(ExternalAppContext.require(request), id, true);
    }

    @PostMapping("/triggers/{id}/disable")
    public Map<String, Object> disableTrigger(HttpServletRequest request, @PathVariable String id) {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, id);
        return externalResourceService.setTriggerEnabled(ExternalAppContext.require(request), id, false);
    }

    // ----------------------------------------------------------------- antrean (OR.Queues)

    @GetMapping("/queues")
    public List<Map<String, Object>> queues(HttpServletRequest request) {
        return externalResourceService.queues(ExternalAppContext.require(request));
    }

    @GetMapping("/queues/{name}/items")
    public List<Map<String, Object>> queueItems(HttpServletRequest request, @PathVariable String name,
                                                @RequestParam(required = false) String status,
                                                @RequestParam(required = false) String limit) {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, name);
        return externalResourceService.queueItems(ExternalAppContext.require(request), name, status, limit);
    }

    @PostMapping("/queues/{name}/items")
    public ResponseEntity<Object> addQueueItem(HttpServletRequest request, @PathVariable String name) throws IOException {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, name);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(externalResourceService.addQueueItem(ExternalAppContext.require(request), name, readBody(request)));
    }

    // ----------------------------------------------------------------- aset (OR.Assets)

    @GetMapping("/assets")
    public List<Map<String, Object>> assets(HttpServletRequest request) {
        return externalResourceService.assets(ExternalAppContext.require(request));
    }

    @GetMapping("/assets/{name}")
    public Map<String, Object> asset(HttpServletRequest request, @PathVariable String name,
                                     @RequestParam(required = false) String folderId) {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, name);
        return externalResourceService.asset(ExternalAppContext.require(request), name, folderId);
    }

    @PutMapping("/assets/{name}")
    public Map<String, Object> setAsset(HttpServletRequest request, @PathVariable String name,
                                        @RequestParam(required = false) String folderId) throws IOException {
        request.setAttribute(ExternalApiAuditInterceptor.RESOURCE_ATTRIBUTE, name);
        return externalResourceService.setAssetValue(ExternalAppContext.require(request), name, folderId,
                readBody(request));
    }

    // ----------------------------------------------------------------- mesin, robot, catatan, audit, kalender

    @GetMapping("/machines")
    public List<Map<String, Object>> machines(HttpServletRequest request) {
        return externalResourceService.machines(ExternalAppContext.require(request));
    }

    @GetMapping("/robots")
    public List<Map<String, Object>> robots(HttpServletRequest request) {
        return externalResourceService.robots(ExternalAppContext.require(request));
    }

    @GetMapping("/logs")
    public List<Map<String, Object>> logs(HttpServletRequest request, @RequestParam Map<String, String> query) {
        return externalResourceService.logs(ExternalAppContext.require(request), query);
    }

    @GetMapping("/audit")
    public List<Map<String, Object>> audit(HttpServletRequest request, @RequestParam Map<String, String> query) {
        return externalResourceService.audit(ExternalAppContext.require(request), query);
    }

    @GetMapping("/calendars")
    public List<Map<String, Object>> calendars(HttpServletRequest request) {
        return externalResourceService.calendars(ExternalAppContext.require(request));
    }

    /** JSON objek, paling besar {@link #MAX_BODY_BYTES} — dibaca sendiri supaya batasnya berlaku sebelum diurai. */
    private Map<String, Object> readBody(HttpServletRequest request) throws IOException {
        if (request.getContentLengthLong() > MAX_BODY_BYTES) {
            throw ApiException.tooLarge("Badan permintaan terlalu besar.").withCode("RequestTooLarge");
        }

        byte[] body;
        try (InputStream in = request.getInputStream()) {
            body = in.readNBytes(MAX_BODY_BYTES + 1);
        }
        if (body.length > MAX_BODY_BYTES) {
            throw ApiException.tooLarge("Badan permintaan terlalu besar.").withCode("RequestTooLarge");
        }
        if (body.length == 0) throw ApiException.badRequest("Badan permintaan kosong.").withCode("InvalidRequest");

        try {
            Map<String, Object> parsed = objectMapper.readValue(body, MAP);
            if (parsed == null) throw ApiException.badRequest("Badan permintaan harus objek JSON.").withCode("InvalidRequest");
            return parsed;
        } catch (IOException e) {
            throw ApiException.badRequest("Badan permintaan bukan JSON yang sah.").withCode("InvalidRequest");
        }
    }
}
