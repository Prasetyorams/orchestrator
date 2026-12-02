package id.jakforge.openorchestrator.audit;

import id.jakforge.openorchestrator.common.ApiExceptionHandler;
import id.jakforge.openorchestrator.repository.ExternalAppRepository;
import id.jakforge.openorchestrator.security.ExternalAppContext;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.lang.NonNull;
import org.springframework.lang.Nullable;
import org.springframework.stereotype.Component;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * Jejak setiap panggilan /api/external/v1 (V27) di audit_logs: aplikasi,
 * tindakan, jalur (pola, tanpa query), status HTTP, correlation ID, kode galat,
 * dan Id sumber daya. Tidak pernah token, header Authorization, atau argumen.
 *
 * <p>Dipasang SEBELUM PermissionInterceptor, supaya penolakan 401/403/429 dari
 * autentikasi juga tercatat untuk aplikasi yang dikenali.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ExternalApiAuditInterceptor implements HandlerInterceptor {

    public static final String CORRELATION_HEADER = "X-Correlation-Id";
    public static final String RESOURCE_ATTRIBUTE = ExternalApiAuditInterceptor.class.getName() + ".resource";
    private static final String CORRELATION_ATTRIBUTE = ExternalApiAuditInterceptor.class.getName() + ".correlation";
    private static final Pattern SAFE_CORRELATION = Pattern.compile("[A-Za-z0-9._:-]{1,64}");

    private static final Map<String, String> ACTIONS = Map.ofEntries(
            Map.entry("GET /api/external/v1/processes", "Daftar proses"),
            Map.entry("GET /api/external/v1/processes/{id}", "Lihat proses"),
            Map.entry("GET /api/external/v1/folders", "Daftar folder"),
            Map.entry("POST /api/external/v1/jobs", "Jalankan job"),
            Map.entry("GET /api/external/v1/jobs", "Daftar job"),
            Map.entry("GET /api/external/v1/jobs/{id}", "Lihat job"),
            Map.entry("POST /api/external/v1/jobs/{id}/cancel", "Batalkan job"),
            Map.entry("GET /api/external/v1/triggers", "Daftar pemicu"),
            Map.entry("POST /api/external/v1/triggers/{id}/enable", "Nyalakan pemicu"),
            Map.entry("POST /api/external/v1/triggers/{id}/disable", "Matikan pemicu"),
            Map.entry("GET /api/external/v1/queues", "Daftar antrean"),
            Map.entry("GET /api/external/v1/queues/{name}/items", "Daftar butir antrean"),
            Map.entry("POST /api/external/v1/queues/{name}/items", "Tambah butir antrean"),
            Map.entry("GET /api/external/v1/assets", "Daftar aset"),
            Map.entry("GET /api/external/v1/assets/{name}", "Lihat aset"),
            Map.entry("PUT /api/external/v1/assets/{name}", "Ubah aset"),
            Map.entry("GET /api/external/v1/machines", "Daftar mesin"),
            Map.entry("GET /api/external/v1/robots", "Daftar robot"),
            Map.entry("GET /api/external/v1/logs", "Baca catatan"),
            Map.entry("GET /api/external/v1/audit", "Baca audit"),
            Map.entry("GET /api/external/v1/calendars", "Daftar kalender"));

    private final ExternalAppRepository repository;

    /** Correlation ID permintaan ini: dari header kalau aman dipakai, selain itu baru. */
    public static String correlationIdOf(HttpServletRequest request) {
        Object known = request.getAttribute(CORRELATION_ATTRIBUTE);
        if (known instanceof String id) return id;

        String header = request.getHeader(CORRELATION_HEADER);
        String id = header != null && SAFE_CORRELATION.matcher(header).matches() ? header : UUID.randomUUID().toString();
        request.setAttribute(CORRELATION_ATTRIBUTE, id);
        return id;
    }

    @Override
    public boolean preHandle(@NonNull HttpServletRequest request, @NonNull HttpServletResponse response,
                             @NonNull Object handler) {
        response.setHeader(CORRELATION_HEADER, correlationIdOf(request));
        return true;
    }

    @Override
    public void afterCompletion(@NonNull HttpServletRequest request, @NonNull HttpServletResponse response,
                                @NonNull Object handler, @Nullable Exception ex) {
        try {
            UUID appId;
            UUID tenantId;
            String name;

            if (request.getAttribute(ExternalAppContext.ATTRIBUTE) instanceof ExternalAppContext app) {
                appId = app.appId();
                tenantId = app.tenantId();
                name = app.name();
            } else if (request.getAttribute(ExternalAppContext.REJECTED_APP_ATTRIBUTE) instanceof UUID rejected) {
                var state = repository.findAuthState(rejected).orElse(null);
                if (state == null) return;
                appId = rejected;
                tenantId = state.tenantId();
                name = state.name();
            } else {
                // Token tidak sah: aplikasinya tidak diketahui, jadi tidak ada yang bisa dicatat atas namanya.
                return;
            }

            Object pattern = request.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE);
            String route = request.getMethod() + " " + (pattern == null ? request.getRequestURI() : pattern);
            Object errorCode = request.getAttribute(ApiExceptionHandler.ERROR_CODE_ATTRIBUTE);
            Object resource = request.getAttribute(RESOURCE_ATTRIBUTE);

            repository.insertAudit(tenantId, appId, name, ACTIONS.getOrDefault(route, "Panggil API"), route,
                    response.getStatus(), correlationIdOf(request), errorCode == null ? null : errorCode.toString(),
                    resource == null ? null : resource.toString());
        } catch (RuntimeException e) {
            // Jejak yang gagal ditulis tidak boleh mengubah jawaban yang sudah terkirim.
            log.warn("Jejak audit API eksternal gagal ditulis: {}", e.getMessage());
        }
    }
}
