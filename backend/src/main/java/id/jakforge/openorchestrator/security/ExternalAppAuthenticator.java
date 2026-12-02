package id.jakforge.openorchestrator.security;

import id.jakforge.openorchestrator.common.ApiException;
import id.jakforge.openorchestrator.repository.ExternalAppRepository;
import id.jakforge.openorchestrator.repository.ExternalAppRepository.AuthState;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpHeaders;
import org.springframework.stereotype.Component;

import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.Set;

/**
 * Autentikasi dan otorisasi panggilan /api/external/v1 (V27).
 *
 * <p>Token harus lolos {@link ExternalTokenService} (tanda tangan, HS256,
 * at+jwt, issuer, audience, umur), LALU aplikasinya harus masih ada, aktif,
 * di penyewa yang sama, dan generasi tokennya masih yang sekarang — aplikasi
 * yang dinonaktifkan atau secret-nya diganti tidak bisa memakai token lamanya.
 * Scope yang berlaku adalah irisan scope token dengan scope aplikasi SAAT INI.
 *
 * <p>401 untuk token yang tidak ada atau tidak sah; 403 untuk scope yang
 * kurang; 429 untuk panggilan yang terlalu rapat.
 */
@Component
@RequiredArgsConstructor
public class ExternalAppAuthenticator {

    static final int REQUESTS_PER_MINUTE = 120;
    static final String INVALID_TOKEN = "Access token tidak ada, tidak sah, atau sudah kedaluwarsa.";
    private static final String BEARER = "Bearer ";
    private static final String REALM = "Bearer realm=\"openorchestrator-external\"";

    private final ExternalTokenService tokenService;
    private final ExternalAppRepository repository;
    private final RateLimiter rateLimiter;

    public ExternalAppContext authenticate(HttpServletRequest request, HttpServletResponse response, String scope) {
        String header = request.getHeader(HttpHeaders.AUTHORIZATION);
        if (header == null || !header.startsWith(BEARER) || header.length() > 4096) {
            throw unauthorized(response, null);
        }

        ExternalTokenService.ExternalToken token;
        try {
            token = tokenService.parse(header.substring(BEARER.length()).trim());
        } catch (Exception e) {
            throw unauthorized(response, "invalid_token");
        }

        AuthState state = repository.findAuthState(token.appId()).orElse(null);
        if (state == null || !state.tenantId().equals(token.tenantId())
                || !ExternalAppRepository.ACTIVE.equals(state.status()) || state.generation() != token.generation()) {
            if (state != null) request.setAttribute(ExternalAppContext.REJECTED_APP_ATTRIBUTE, token.appId());
            throw unauthorized(response, "invalid_token");
        }

        // Scope token yang masih dicakup scope aplikasi SAAT INI: yang dicabut langsung tidak berlaku.
        Set<String> scopes = new LinkedHashSet<>(ExternalScopes.coveredBy(state.scopes(), token.scopes()));
        ExternalAppContext context = new ExternalAppContext(token.appId(), state.tenantId(), state.name(),
                token.clientId(), scopes);
        request.setAttribute(ExternalAppContext.ATTRIBUTE, context);

        if (!rateLimiter.tryAcquire("app:" + token.appId(), REQUESTS_PER_MINUTE, Duration.ofMinutes(1))) {
            response.setHeader(HttpHeaders.RETRY_AFTER, "60");
            throw ApiException.tooManyRequests("Terlalu banyak permintaan dari aplikasi ini. Coba lagi sebentar lagi.")
                    .withCode("RateLimited");
        }

        if (!context.has(scope)) {
            response.setHeader(HttpHeaders.WWW_AUTHENTICATE,
                    REALM + ", error=\"insufficient_scope\", scope=\"" + scope + "\"");
            throw ApiException.forbidden("Aplikasi ini tidak punya scope " + scope + ".").withCode("insufficient_scope");
        }

        repository.touchLastUsed(token.appId());
        return context;
    }

    private static ApiException unauthorized(HttpServletResponse response, String error) {
        response.setHeader(HttpHeaders.WWW_AUTHENTICATE, error == null ? REALM : REALM + ", error=\"" + error + "\"");
        return ApiException.unauthorized(INVALID_TOKEN).withCode(error == null ? "missing_token" : error);
    }
}
