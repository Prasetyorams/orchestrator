package id.jakforge.openorchestrator.controller;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import id.jakforge.openorchestrator.audit.ExternalApiAuditInterceptor;
import id.jakforge.openorchestrator.common.ApiException;
import id.jakforge.openorchestrator.security.ExternalAppContext;
import id.jakforge.openorchestrator.service.ExternalJobService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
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
    private final ObjectMapper objectMapper;

    @GetMapping("/processes")
    public List<Map<String, Object>> processes(HttpServletRequest request) {
        return externalJobService.processes(ExternalAppContext.require(request));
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
