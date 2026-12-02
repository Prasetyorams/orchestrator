package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.repository.ExternalAppRepository;
import id.jakforge.openorchestrator.repository.ExternalAppRepository.Credentials;
import id.jakforge.openorchestrator.security.ClientSecrets;
import id.jakforge.openorchestrator.security.ExternalScopes;
import id.jakforge.openorchestrator.security.ExternalTokenService;
import id.jakforge.openorchestrator.security.RateLimiter;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

/**
 * OAuth 2.0 Client Credentials (RFC 6749 bagian 4.4) untuk aplikasi eksternal (V27).
 *
 * <p>Galatnya bentuk OAuth ({@code error}, {@code error_description}); secret
 * tidak pernah masuk catatan atau audit. Pembatas laju: per IP, dan client ID
 * yang salah secret berkali-kali dikunci sementara.
 */
@Slf4j
@Service
@RequiredArgsConstructor
public class OAuthTokenService {

    static final String GRANT_TYPE = "client_credentials";
    static final int REQUESTS_PER_IP_PER_MINUTE = 30;
    static final int FAILURES_BEFORE_LOCK = 5;
    static final Duration FAILURE_WINDOW = Duration.ofMinutes(15);

    private final ExternalAppRepository repository;
    private final ExternalTokenService tokenService;
    private final RateLimiter rateLimiter;
    private final Clock clock;

    /** Jawaban endpoint token: status HTTP dan badannya. */
    public record Result(HttpStatus status, Map<String, Object> body) {

        public static Result error(HttpStatus status, String error, String description) {
            Map<String, Object> body = new LinkedHashMap<>();
            body.put("error", error);
            body.put("error_description", description);
            return new Result(status, body);
        }
    }

    /**
     * @param clientId     dari badan atau header Basic, sudah dipisah pemanggil
     * @param clientSecret idem; tidak pernah dicatat
     */
    public Result issue(String grantType, String clientId, String clientSecret, String scope, String remoteAddress,
                        String correlationId) {
        if (!rateLimiter.tryAcquire("token-ip:" + remoteAddress, REQUESTS_PER_IP_PER_MINUTE, Duration.ofMinutes(1))) {
            return Result.error(HttpStatus.TOO_MANY_REQUESTS, "slow_down", "Terlalu banyak permintaan token. Coba lagi sebentar lagi.");
        }
        if (grantType == null || grantType.isBlank()) {
            return Result.error(HttpStatus.BAD_REQUEST, "invalid_request", "grant_type wajib diisi.");
        }
        if (!GRANT_TYPE.equals(grantType)) {
            return Result.error(HttpStatus.BAD_REQUEST, "unsupported_grant_type", "Hanya grant_type=client_credentials.");
        }
        if (clientId == null || clientId.isBlank() || clientId.length() > 64 || clientSecret == null || clientSecret.isEmpty()) {
            return Result.error(HttpStatus.UNAUTHORIZED, "invalid_client", "client_id dan client_secret wajib diisi.");
        }

        String lockKey = "token-client:" + clientId;
        if (rateLimiter.count(lockKey, FAILURE_WINDOW) >= FAILURES_BEFORE_LOCK) {
            return Result.error(HttpStatus.TOO_MANY_REQUESTS, "slow_down",
                    "Terlalu banyak percobaan gagal untuk client ini. Coba lagi nanti.");
        }

        Credentials app = repository.findCredentials(clientId).orElse(null);
        boolean secretOk = ClientSecrets.matches(clientSecret, app == null ? null : app.secretHash());

        if (app == null || !secretOk) {
            rateLimiter.record(lockKey);
            if (app != null) audit(app, "Token ditolak", 401, correlationId, "invalid_client");
            return invalidClient();
        }

        if (!ExternalAppRepository.ACTIVE.equals(app.status())) {
            audit(app, "Token ditolak", 401, correlationId, "app_inactive");
            return invalidClient();
        }

        Instant now = clock.instant();
        if (app.secretExpiresAt() != null && !now.isBefore(app.secretExpiresAt())) {
            audit(app, "Token ditolak", 401, correlationId, "secret_expired");
            return invalidClient();
        }

        Set<String> granted;
        try {
            Set<String> requested = ExternalScopes.parse(scope);
            granted = requested.isEmpty() ? new LinkedHashSet<>(app.scopes()) : requested;
        } catch (IllegalArgumentException e) {
            audit(app, "Token ditolak", 400, correlationId, "invalid_scope");
            return Result.error(HttpStatus.BAD_REQUEST, "invalid_scope", "Scope tidak dikenal.");
        }

        // OR.X boleh meminta OR.X.Read atau OR.X.Write saja (lebih sempit), tidak sebaliknya.
        if (granted.isEmpty() || ExternalScopes.coveredBy(app.scopes(), granted).size() != granted.size()) {
            audit(app, "Token ditolak", 400, correlationId, "invalid_scope");
            return Result.error(HttpStatus.BAD_REQUEST, "invalid_scope",
                    "Scope yang diminta tidak diberikan kepada aplikasi ini.");
        }

        rateLimiter.reset(lockKey);
        String token = tokenService.issue(app.id(), app.tenantId(), clientId, granted, app.generation(), now,
                Duration.ofSeconds(app.tokenTtlSeconds()));
        repository.recordTokenIssued(app.id());
        audit(app, "Token diterbitkan", 200, correlationId, null);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("access_token", token);
        body.put("token_type", "Bearer");
        body.put("expires_in", app.tokenTtlSeconds());
        body.put("scope", ExternalScopes.format(granted));
        return new Result(HttpStatus.OK, body);
    }

    /** Sengaja satu jawaban untuk client tak dikenal, secret salah, nonaktif, dan secret kedaluwarsa. */
    private static Result invalidClient() {
        return Result.error(HttpStatus.UNAUTHORIZED, "invalid_client", "Autentikasi client gagal.");
    }

    private void audit(Credentials app, String action, int status, String correlationId, String errorCode) {
        try {
            repository.insertAudit(app.tenantId(), app.id(), app.name(), action, "POST /api/oauth/token", status,
                    correlationId, errorCode, null);
        } catch (RuntimeException e) {
            log.warn("Jejak audit token aplikasi {} gagal ditulis: {}", app.id(), e.getMessage());
        }
    }
}
