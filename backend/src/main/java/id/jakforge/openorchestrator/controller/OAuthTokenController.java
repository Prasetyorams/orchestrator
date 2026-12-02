package id.jakforge.openorchestrator.controller;

import id.jakforge.openorchestrator.audit.ExternalApiAuditInterceptor;
import id.jakforge.openorchestrator.service.OAuthTokenService;
import jakarta.servlet.http.HttpServletRequest;
import lombok.RequiredArgsConstructor;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RestController;

import java.nio.charset.StandardCharsets;
import java.util.Base64;
import java.util.Map;

/**
 * {@code POST /api/oauth/token} — OAuth 2.0 Client Credentials untuk aplikasi
 * eksternal (V27). Badannya application/x-www-form-urlencoded; client boleh
 * mengirim kredensialnya di badan (client_secret_post) atau header Basic
 * (client_secret_basic), tidak keduanya.
 */
@RestController
@RequiredArgsConstructor
public class OAuthTokenController {

    private final OAuthTokenService tokenService;

    @PostMapping("/api/oauth/token")
    public ResponseEntity<Map<String, Object>> token(HttpServletRequest request) {
        String correlationId = ExternalApiAuditInterceptor.correlationIdOf(request);
        OAuthTokenService.Result result;

        String contentType = request.getContentType();
        if (contentType == null || !MediaType.APPLICATION_FORM_URLENCODED.isCompatibleWith(MediaType.parseMediaType(contentType))) {
            result = OAuthTokenService.Result.error(HttpStatus.BAD_REQUEST, "invalid_request",
                    "Badan permintaan harus application/x-www-form-urlencoded.");
        } else {
            String clientId = request.getParameter("client_id");
            String clientSecret = request.getParameter("client_secret");
            String basic = request.getHeader(HttpHeaders.AUTHORIZATION);

            if (basic != null && basic.regionMatches(true, 0, "Basic ", 0, 6)) {
                String[] pair = decodeBasic(basic.substring(6).trim());
                if (pair == null || clientSecret != null) {
                    result = OAuthTokenService.Result.error(HttpStatus.BAD_REQUEST, "invalid_request",
                            "Kirim kredensial client di header Basic ATAU di badan, tidak keduanya.");
                    return respond(result, correlationId);
                }
                clientId = pair[0];
                clientSecret = pair[1];
            }

            result = tokenService.issue(request.getParameter("grant_type"), clientId, clientSecret,
                    request.getParameter("scope"), request.getRemoteAddr(), correlationId);
        }

        return respond(result, correlationId);
    }

    private static ResponseEntity<Map<String, Object>> respond(OAuthTokenService.Result result, String correlationId) {
        ResponseEntity.BodyBuilder builder = ResponseEntity.status(result.status())
                .cacheControl(CacheControl.noStore())
                .header(HttpHeaders.PRAGMA, "no-cache")
                .header(ExternalApiAuditInterceptor.CORRELATION_HEADER, correlationId);
        if (result.status() == HttpStatus.UNAUTHORIZED) {
            builder.header(HttpHeaders.WWW_AUTHENTICATE, "Basic realm=\"openorchestrator-external\"");
        }
        if (result.status() == HttpStatus.TOO_MANY_REQUESTS) builder.header(HttpHeaders.RETRY_AFTER, "60");
        return builder.body(result.body());
    }

    /** "id:secret" dari Basic; komponennya URL-encoded menurut RFC 6749 2.3.1. */
    private static String[] decodeBasic(String value) {
        try {
            String decoded = new String(Base64.getDecoder().decode(value), StandardCharsets.UTF_8);
            int colon = decoded.indexOf(':');
            if (colon <= 0) return null;
            return new String[] {
                    java.net.URLDecoder.decode(decoded.substring(0, colon), StandardCharsets.UTF_8),
                    java.net.URLDecoder.decode(decoded.substring(colon + 1), StandardCharsets.UTF_8) };
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
