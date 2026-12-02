package id.jakforge.openorchestrator.security;

import jakarta.servlet.http.HttpServletRequest;

import java.util.Set;
import java.util.UUID;

/**
 * Aplikasi eksternal yang sudah dikenali untuk satu permintaan /api/external/v1
 * (V27). Disimpan sebagai atribut permintaan, bukan di SecurityContext: token
 * aplikasi tidak pernah menjadi principal pengguna di endpoint lain.
 */
public record ExternalAppContext(UUID appId, UUID tenantId, String name, String clientId, Set<String> scopes) {

    public static final String ATTRIBUTE = ExternalAppContext.class.getName();
    /** Id aplikasi yang tokennya sah tetapi ditolak (nonaktif, dicabut) — untuk jejak audit. */
    public static final String REJECTED_APP_ATTRIBUTE = ExternalAppContext.class.getName() + ".rejected";

    public static ExternalAppContext require(HttpServletRequest request) {
        Object context = request.getAttribute(ATTRIBUTE);
        if (context instanceof ExternalAppContext app) return app;
        throw new IllegalStateException("Permintaan ini belum melewati autentikasi aplikasi eksternal.");
    }

    /** Scope .Read/.Write yang diminta endpoint; OR.X memenuhi keduanya (V28). */
    public boolean has(String scope) {
        return ExternalScopes.covers(scopes, scope);
    }
}
