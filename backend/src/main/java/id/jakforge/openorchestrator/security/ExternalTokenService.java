package id.jakforge.openorchestrator.security;

import id.jakforge.openorchestrator.config.OpenOrchestratorProperties;
import io.jsonwebtoken.Claims;
import io.jsonwebtoken.Jws;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import javax.crypto.Mac;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Duration;
import java.time.Instant;
import java.util.Date;
import java.util.Set;
import java.util.UUID;

/**
 * Access token aplikasi eksternal (V27), terpisah dari token pengguna.
 *
 * <p>Kuncinya diturunkan dari JWT_SECRET dengan label tersendiri (HMAC), jadi
 * token pengguna tidak pernah lolos verifikasi di sini dan sebaliknya — tanpa
 * rahasia baru di .env. Selain tanda tangan, yang diperiksa: algoritma (hanya
 * HS256), {@code typ} at+jwt, issuer, audience, dan kedaluwarsa. Status
 * aplikasi, generasi token, dan scope-nya diperiksa terhadap basis data di
 * setiap permintaan ({@link ExternalAppAuthenticator}): tanda tangan yang sah
 * saja tidak cukup.
 */
@Component
public class ExternalTokenService {

    public static final String ISSUER = "openorchestrator";
    public static final String AUDIENCE = "openorchestrator-external-api";
    static final String TOKEN_TYPE = "at+jwt";
    static final String ALGORITHM = "HS256";
    private static final String KEY_LABEL = "openorchestrator/external-apps/v1";
    private static final long CLOCK_SKEW_SECONDS = 30;

    /** Isi token yang sudah lolos pemeriksaan kriptografis. */
    public record ExternalToken(UUID appId, UUID tenantId, String clientId, Set<String> scopes, int generation,
                                Instant expiresAt) {
    }

    private final SecretKey key;

    @Autowired
    public ExternalTokenService(OpenOrchestratorProperties properties) {
        this(properties.jwt().secret());
    }

    ExternalTokenService(String jwtSecret) {
        this.key = deriveKey(jwtSecret);
    }

    public String issue(UUID appId, UUID tenantId, String clientId, Set<String> scopes, int generation,
                        Instant issuedAt, Duration ttl) {
        return Jwts.builder()
                .header().type(TOKEN_TYPE).and()
                .issuer(ISSUER)
                .audience().add(AUDIENCE).and()
                .subject(appId.toString())
                .id(UUID.randomUUID().toString())
                .issuedAt(Date.from(issuedAt))
                .expiration(Date.from(issuedAt.plus(ttl)))
                .claim("tenantId", tenantId.toString())
                .claim("client_id", clientId)
                .claim("scope", ExternalScopes.format(scopes))
                .claim("gen", generation)
                .signWith(key, Jwts.SIG.HS256)
                .compact();
    }

    /**
     * @throws JwtException             tanda tangan, algoritma, jenis, issuer, audience, atau umur tidak sah
     * @throws IllegalArgumentException isinya bukan token aplikasi eksternal
     */
    public ExternalToken parse(String token) {
        Jws<Claims> jws = Jwts.parser()
                .verifyWith(key)
                .requireIssuer(ISSUER)
                .requireAudience(AUDIENCE)
                .clockSkewSeconds(CLOCK_SKEW_SECONDS)
                .build()
                .parseSignedClaims(token);

        if (!ALGORITHM.equals(jws.getHeader().getAlgorithm()) || !TOKEN_TYPE.equals(jws.getHeader().getType())) {
            throw new IllegalArgumentException("Bukan access token aplikasi eksternal.");
        }

        Claims claims = jws.getPayload();
        Number generation = claims.get("gen", Number.class);
        if (generation == null || claims.getExpiration() == null) {
            throw new IllegalArgumentException("Token tidak lengkap.");
        }

        return new ExternalToken(UUID.fromString(claims.getSubject()),
                UUID.fromString(claims.get("tenantId", String.class)), claims.get("client_id", String.class),
                ExternalScopes.parse(claims.get("scope", String.class)), generation.intValue(),
                claims.getExpiration().toInstant());
    }

    private static SecretKey deriveKey(String jwtSecret) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(jwtSecret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return Keys.hmacShaKeyFor(mac.doFinal(KEY_LABEL.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }
}
