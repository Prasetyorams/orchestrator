package id.jakforge.openorchestrator.security;

import id.jakforge.openorchestrator.common.ApiException;
import id.jakforge.openorchestrator.repository.ExternalAppRepository;
import id.jakforge.openorchestrator.support.AdjustableClock;
import id.jakforge.openorchestrator.support.RecordingDatabase;
import io.jsonwebtoken.ExpiredJwtException;
import io.jsonwebtoken.JwtException;
import io.jsonwebtoken.Jwts;
import io.jsonwebtoken.security.Keys;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Aplikasi eksternal (V27): secret, token terpisah, dan autentikasi /api/external/v1. */
class ExternalAppSecurityTest {

    private static final String JWT_SECRET = "rahasia-uji-yang-panjangnya-lebih-dari-tiga-puluh-dua";
    private static final Set<String> JOBS = new LinkedHashSet<>(List.of(ExternalScopes.JOBS_WRITE, ExternalScopes.JOBS_READ));

    private final ExternalTokenService tokens = new ExternalTokenService(JWT_SECRET);
    private final UUID appId = UUID.randomUUID();
    private final UUID tenantId = UUID.randomUUID();

    // ------------------------------------------------------------- secret

    @Test
    @DisplayName("client ID dan secret acak, berawalan, tidak pernah sama; yang disimpan hanya BCrypt")
    void secrets() {
        String secret = ClientSecrets.newSecret();
        assertTrue(secret.startsWith("oo_cs_") && secret.length() >= 40, secret);
        assertNotEquals(secret, ClientSecrets.newSecret());
        assertTrue(ClientSecrets.newClientId().startsWith("oo_app_"));

        String hash = ClientSecrets.hash(secret);
        assertTrue(hash.startsWith("$2a$12$"), hash);
        assertFalse(hash.contains(secret));
        assertTrue(ClientSecrets.matches(secret, hash));
        assertFalse(ClientSecrets.matches(secret + "x", hash));
        assertFalse(ClientSecrets.matches(secret, null), "client tak dikenal");
        assertFalse(ClientSecrets.matches("", hash));
    }

    // ------------------------------------------------------------- token

    @Test
    @DisplayName("token terbit dan terbaca: aplikasi, penyewa, scope, generasi")
    void tokenRoundTrip() {
        String token = tokens.issue(appId, tenantId, "oo_app_x", JOBS, 3, Instant.now(), Duration.ofMinutes(15));
        ExternalTokenService.ExternalToken parsed = tokens.parse(token);

        assertEquals(appId, parsed.appId());
        assertEquals(tenantId, parsed.tenantId());
        assertEquals(JOBS, parsed.scopes());
        assertEquals(3, parsed.generation());
    }

    @Test
    @DisplayName("token kedaluwarsa, kunci lain, dan token pengguna ditolak")
    void rejectedTokens() {
        String expired = tokens.issue(appId, tenantId, "c", JOBS, 1, Instant.now().minus(Duration.ofHours(1)),
                Duration.ofMinutes(15));
        assertThrows(ExpiredJwtException.class, () -> tokens.parse(expired));

        String otherKey = new ExternalTokenService(JWT_SECRET + "-lain").issue(appId, tenantId, "c", JOBS, 1,
                Instant.now(), Duration.ofMinutes(15));
        assertThrows(JwtException.class, () -> tokens.parse(otherKey));

        String userToken = new JwtService(JWT_SECRET, 60).issueToken(UUID.randomUUID(), tenantId, "admin", "Administrator");
        assertThrows(JwtException.class, () -> tokens.parse(userToken), "token pengguna bukan token aplikasi");

        String appToken = tokens.issue(appId, tenantId, "c", JOBS, 1, Instant.now(), Duration.ofMinutes(15));
        assertThrows(JwtException.class, () -> new JwtService(JWT_SECRET, 60).parsePrincipal(appToken),
                "token aplikasi tidak berlaku sebagai token pengguna");
    }

    @Test
    @DisplayName("tanda tangan sah tapi issuer, audience, typ, atau algoritma lain: ditolak")
    void claimsAndHeaderAreChecked() {
        var key = Keys.hmacShaKeyFor(derive());
        Instant now = Instant.now();

        String wrongIssuer = Jwts.builder().header().type("at+jwt").and().issuer("lain").audience()
                .add(ExternalTokenService.AUDIENCE).and().subject(appId.toString()).claim("tenantId", tenantId.toString())
                .claim("gen", 1).issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(60))).signWith(key).compact();
        assertThrows(JwtException.class, () -> tokens.parse(wrongIssuer));

        String wrongAudience = Jwts.builder().header().type("at+jwt").and().issuer(ExternalTokenService.ISSUER)
                .audience().add("dasbor").and().subject(appId.toString()).claim("tenantId", tenantId.toString())
                .claim("gen", 1).issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(60))).signWith(key).compact();
        assertThrows(JwtException.class, () -> tokens.parse(wrongAudience));

        String noType = Jwts.builder().issuer(ExternalTokenService.ISSUER).audience().add(ExternalTokenService.AUDIENCE)
                .and().subject(appId.toString()).claim("tenantId", tenantId.toString()).claim("gen", 1)
                .issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(60))).signWith(key).compact();
        assertThrows(IllegalArgumentException.class, () -> tokens.parse(noType));

        String hs512 = Jwts.builder().header().type("at+jwt").and().issuer(ExternalTokenService.ISSUER).audience()
                .add(ExternalTokenService.AUDIENCE).and().subject(appId.toString()).claim("tenantId", tenantId.toString())
                .claim("gen", 1).issuedAt(Date.from(now)).expiration(Date.from(now.plusSeconds(60)))
                .signWith(Keys.hmacShaKeyFor(concat(derive(), derive())), Jwts.SIG.HS512).compact();
        assertThrows(Exception.class, () -> tokens.parse(hs512));

        String unsigned = Jwts.builder().issuer(ExternalTokenService.ISSUER).subject(appId.toString()).compact();
        assertThrows(JwtException.class, () -> tokens.parse(unsigned), "alg none");
    }

    @Test
    @DisplayName("scope OR.* (V28): dipisah spasi, nama V27 diterjemahkan, tak dikenal ditolak, OR.X mencakup .Read/.Write")
    void scopes() {
        assertEquals(Set.of("OR.Jobs.Read", "OR.Jobs.Write"), ExternalScopes.parse(" OR.Jobs.Read  OR.Jobs.Write "));
        assertEquals(Set.of("OR.Jobs.Write", "OR.Execution.Read"), ExternalScopes.parse("jobs:create jobs:cancel processes:read"));
        assertTrue(ExternalScopes.parse(null).isEmpty());
        assertThrows(IllegalArgumentException.class, () -> ExternalScopes.parse("OR.Jobs.Read OR.Hypervisor"));
        assertThrows(IllegalArgumentException.class, () -> ExternalScopes.parse("OR.Folders.Write"), "Folders hanya baca");
        assertEquals("OR.Execution.Read OR.Jobs.Read OR.Jobs.Write",
                ExternalScopes.format(Set.of("OR.Jobs.Write", "OR.Execution.Read", "OR.Jobs.Read")));
        assertEquals(23, ExternalScopes.ALL.size());

        assertTrue(ExternalScopes.covers(Set.of("OR.Jobs"), "OR.Jobs.Read"));
        assertTrue(ExternalScopes.covers(Set.of("OR.Jobs"), "OR.Jobs.Write"));
        assertFalse(ExternalScopes.covers(Set.of("OR.Jobs.Read"), "OR.Jobs.Write"));
        assertFalse(ExternalScopes.covers(Set.of("OR.Jobs.Read"), "OR.Jobs"), "yang sempit tidak mencakup yang luas");
        assertEquals(Set.of("OR.Jobs.Read"), ExternalScopes.coveredBy(Set.of("OR.Jobs"), Set.of("OR.Jobs.Read", "OR.Queues")));
    }

    @Test
    @DisplayName("pembatas laju: jendela geser per kunci")
    void rateLimiter() {
        AdjustableClock clock = new AdjustableClock(Instant.parse("2026-12-02T00:00:00Z"), ZoneOffset.UTC);
        RateLimiter limiter = new RateLimiter(clock);

        for (int i = 0; i < 3; i++) assertTrue(limiter.tryAcquire("a", 3, Duration.ofMinutes(1)));
        assertFalse(limiter.tryAcquire("a", 3, Duration.ofMinutes(1)));
        assertTrue(limiter.tryAcquire("b", 3, Duration.ofMinutes(1)), "kunci lain tidak terpengaruh");

        clock.advance(Duration.ofSeconds(61));
        assertTrue(limiter.tryAcquire("a", 3, Duration.ofMinutes(1)));
        assertEquals(1, limiter.count("a", Duration.ofMinutes(1)));
    }

    // ------------------------------------------------------------- autentikasi API

    /** Repositori palsu: keadaan aplikasi diatur uji. */
    private static final class FakeApps extends ExternalAppRepository {
        final Map<UUID, AuthState> states = new HashMap<>();
        int touched;

        FakeApps() {
            super(new RecordingDatabase());
        }

        @Override
        public Optional<AuthState> findAuthState(UUID appId) {
            return Optional.ofNullable(states.get(appId));
        }

        @Override
        public void touchLastUsed(UUID appId) {
            touched++;
        }
    }

    private ExternalAppContext call(ExternalAppAuthenticator authenticator, String token, String scope,
                                    MockHttpServletResponse response) {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", "/api/external/v1/jobs");
        if (token != null) request.addHeader("Authorization", "Bearer " + token);
        return authenticator.authenticate(request, response, scope);
    }

    @Test
    @DisplayName("API eksternal: 401 tanpa/rusak/nonaktif/generasi lama, 403 scope kurang, 429 terlalu rapat")
    void authenticator() {
        FakeApps apps = new FakeApps();
        RateLimiter limiter = new RateLimiter(new AdjustableClock(Instant.now(), ZoneOffset.UTC));
        ExternalAppAuthenticator authenticator = new ExternalAppAuthenticator(tokens, apps, limiter);
        apps.states.put(appId, new ExternalAppRepository.AuthState(tenantId, "Penjadwal", "Active", 2, JOBS));

        String token = tokens.issue(appId, tenantId, "c", JOBS, 2, Instant.now(), Duration.ofMinutes(15));
        ExternalAppContext context = call(authenticator, token, ExternalScopes.JOBS_WRITE, new MockHttpServletResponse());
        assertEquals(appId, context.appId());
        assertEquals(1, apps.touched);

        MockHttpServletResponse missing = new MockHttpServletResponse();
        ApiException noToken = assertThrows(ApiException.class, () -> call(authenticator, null, ExternalScopes.JOBS_READ, missing));
        assertEquals(HttpStatus.UNAUTHORIZED, noToken.status());
        assertTrue(missing.getHeader("WWW-Authenticate").startsWith("Bearer"));

        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ApiException.class,
                () -> call(authenticator, "bukan.token.sah", ExternalScopes.JOBS_READ, new MockHttpServletResponse())).status());

        // Secret diganti atau aplikasi dinonaktifkan: generasi naik, token lama mati.
        apps.states.put(appId, new ExternalAppRepository.AuthState(tenantId, "Penjadwal", "Active", 3, JOBS));
        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ApiException.class,
                () -> call(authenticator, token, ExternalScopes.JOBS_READ, new MockHttpServletResponse())).status());

        apps.states.put(appId, new ExternalAppRepository.AuthState(tenantId, "Penjadwal", "Inactive", 2, JOBS));
        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ApiException.class,
                () -> call(authenticator, token, ExternalScopes.JOBS_READ, new MockHttpServletResponse())).status());

        // Scope yang dicabut dari aplikasi tidak berlaku lagi walau tokennya masih membawanya.
        apps.states.put(appId, new ExternalAppRepository.AuthState(tenantId, "Penjadwal", "Active", 2,
                Set.of(ExternalScopes.JOBS_READ)));
        MockHttpServletResponse forbidden = new MockHttpServletResponse();
        ApiException scope = assertThrows(ApiException.class,
                () -> call(authenticator, token, ExternalScopes.JOBS_WRITE, forbidden));
        assertEquals(HttpStatus.FORBIDDEN, scope.status());
        assertTrue(forbidden.getHeader("WWW-Authenticate").contains("insufficient_scope"));
        assertEquals(HttpStatus.FORBIDDEN, assertThrows(ApiException.class,
                () -> call(authenticator, token, ExternalScopes.QUEUES_WRITE, new MockHttpServletResponse())).status());

        // OR.Jobs di aplikasi mencakup token yang membawa OR.Jobs.Read dan OR.Jobs.Write.
        apps.states.put(appId, new ExternalAppRepository.AuthState(tenantId, "Penjadwal", "Active", 2, Set.of("OR.Jobs")));
        assertEquals(appId, call(authenticator, token, ExternalScopes.JOBS_WRITE, new MockHttpServletResponse()).appId());

        String userToken = new JwtService(JWT_SECRET, 60).issueToken(UUID.randomUUID(), tenantId, "admin", "Administrator");
        assertEquals(HttpStatus.UNAUTHORIZED, assertThrows(ApiException.class,
                () -> call(authenticator, userToken, ExternalScopes.JOBS_READ, new MockHttpServletResponse())).status());

        apps.states.put(appId, new ExternalAppRepository.AuthState(tenantId, "Penjadwal", "Active", 2, JOBS));
        int ok = 0;
        ApiException limited = null;
        for (int i = 0; i < ExternalAppAuthenticator.REQUESTS_PER_MINUTE + 5 && limited == null; i++) {
            try {
                call(authenticator, token, ExternalScopes.JOBS_READ, new MockHttpServletResponse());
                ok++;
            } catch (ApiException e) {
                limited = e;
            }
        }
        assertEquals(HttpStatus.TOO_MANY_REQUESTS, limited.status());
        assertTrue(ok < ExternalAppAuthenticator.REQUESTS_PER_MINUTE);
    }

    // ------------------------------------------------------------- bantu

    private static byte[] derive() {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(JWT_SECRET.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            return mac.doFinal("openorchestrator/external-apps/v1".getBytes(StandardCharsets.UTF_8));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static byte[] concat(byte[] a, byte[] b) {
        byte[] result = new byte[a.length + b.length];
        System.arraycopy(a, 0, result, 0, a.length);
        System.arraycopy(b, 0, result, a.length, b.length);
        return result;
    }
}
