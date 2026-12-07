package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.request.ChangePasswordRequest;
import com.openorchestrator.dto.request.LoginRequest;
import com.openorchestrator.dto.request.UpdateProfileRequest;
import com.openorchestrator.dto.response.LoginResponse;
import com.openorchestrator.model.UserAccess;
import com.openorchestrator.repository.AssistantSessionRepository;
import com.openorchestrator.repository.DashboardSessionRepository;
import com.openorchestrator.repository.SessionSettingsRepository;
import com.openorchestrator.repository.UserRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.security.JwtService;
import com.openorchestrator.security.PasswordPolicy;
import com.openorchestrator.security.Passwords;
import com.openorchestrator.security.PermissionService;
import com.openorchestrator.support.RecordingDatabase;
import com.openorchestrator.support.TestProperties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.springframework.http.HttpStatus;

import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import java.time.Clock;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertArrayEquals;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Masuk, profil, dan kata sandi milik pengguna yang sedang masuk.
 *
 * <p>Repositorinya palsu, bukan mock: yang diuji aturan di layanan, dan
 * repositori palsu cukup mencatat apa yang diminta tanpa menyeret agen
 * bytecode ke uji yang tidak membutuhkannya.
 *
 * <p>Pemeriksaan bentuk isian — wajib diisi, panjang maksimal — ada di anotasi
 * permintaannya dan diuji di {@code RequestValidationTest}.
 */
class AuthServiceTest {

    private static final String ADMIN_PASSWORD = "sandi-benar-123";

    private final OpenOrchestratorPrincipal principal =
            new OpenOrchestratorPrincipal(UUID.randomUUID(), UUID.randomUUID(), "OO_Admin", "Administrator");

    private final FakeUserRepository users = new FakeUserRepository();
    private final JwtService jwtService = new JwtService("k".repeat(32), 60);

    /** Sambungan Open Assistant: hanya perintah SQL-nya yang direkam. */
    private final RecordingDatabase assistantDatabase = new RecordingDatabase();

    /** Sesi dasbor (V18): hanya perintah SQL-nya yang direkam. */
    private final RecordingDatabase dashboardDatabase = new RecordingDatabase();

    private final AuthService authService = new AuthService(users, jwtService,
            new PermissionService(users, TestProperties.defaults(), Clock.systemUTC()),
            new AssistantSignInService(new AssistantSessionRepository(assistantDatabase), users, null, jwtService,
                    Clock.systemUTC()),
            new DashboardSessionService(new DashboardSessionRepository(dashboardDatabase),
                    new SessionSettingsService(new SessionSettingsRepository(dashboardDatabase), TestProperties.defaults(),
                            Clock.systemUTC()), null, Clock.systemUTC()));

    // ---------- masuk ----------

    @Test
    @DisplayName("masuk dengan kata sandi benar mengembalikan token dan identitasnya")
    void loginReturnsTokenAndIdentity() {
        users.storeLoginRow(true, Passwords.hash(ADMIN_PASSWORD));

        LoginResponse login = authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD));

        assertEquals("OO_Admin", jwtService.parsePrincipal(login.token()).username());
        assertEquals(60, login.expiresInMinutes());
        assertEquals("Administrator", login.role());
        assertEquals("default", login.tenantName());
        assertTrue(users.loginRecorded);
    }

    @Test
    @DisplayName("kata sandi salah, akun nonaktif, dan pengguna tak dikenal dijawab SAMA: 401")
    void rejectedLoginsLookTheSame() {
        users.storeLoginRow(true, Passwords.hash(ADMIN_PASSWORD));
        ApiException wrongPassword = assertThrows(ApiException.class,
                () -> authService.login(new LoginRequest("OO_Admin", "tebakan")));

        users.storeLoginRow(false, Passwords.hash(ADMIN_PASSWORD));
        ApiException inactive = assertThrows(ApiException.class,
                () -> authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD)));

        users.loginRow = null;
        ApiException unknown = assertThrows(ApiException.class,
                () -> authService.login(new LoginRequest("siapa", ADMIN_PASSWORD)));

        for (ApiException error : List.of(wrongPassword, inactive, unknown)) {
            assertEquals(HttpStatus.UNAUTHORIZED, error.status());
            assertEquals("Nama pengguna atau kata sandi salah.", error.getMessage());
        }
    }

    @Test
    @DisplayName("hash dengan putaran lama di-hash ulang saat berhasil masuk")
    void weakHashIsUpgradedOnLogin() {
        String weakHash = weakHashOf(ADMIN_PASSWORD);
        users.storeLoginRow(true, weakHash);

        authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD));

        assertTrue(Passwords.needsRehash(weakHash));
        assertTrue(Passwords.verify(ADMIN_PASSWORD, users.newHash));
        assertFalse(Passwords.needsRehash(users.newHash));
    }

    // ---------- profil ----------

    @Test
    @DisplayName("profil tersimpan sesudah dipangkas, dan yang dikembalikan profil dari basis data beserta izinnya")
    void profileIsSavedTrimmed() {
        Map<String, Object> profile = authService.updateProfile(principal,
                new UpdateProfileRequest("  Pras  ", " pras@contoh.id "));

        assertArrayEquals(new String[] { "Pras", "pras@contoh.id" }, users.lastProfile);
        assertEquals("OO_Admin", profile.get("username"));
        assertEquals(List.of(), profile.get("permissions"));
    }

    @Test
    @DisplayName("surel yang dikosongkan berarti dihapus")
    void emptyEmailIsCleared() {
        authService.updateProfile(principal, new UpdateProfileRequest("Pras", ""));

        assertEquals("Pras", users.lastProfile[0]);
        assertNull(users.lastProfile[1]);
    }

    @Test
    @DisplayName("surel yang bentuknya salah ditolak 400, dan tidak ada yang disimpan")
    void malformedEmailIsRejected() {
        for (String invalidEmail : new String[] { "pras.contoh.id", "pras@contoh", "pras @contoh.id", "@contoh.id" }) {
            assertEquals(HttpStatus.BAD_REQUEST, statusOf(() ->
                    authService.updateProfile(principal, new UpdateProfileRequest("Pras", invalidEmail))), invalidEmail);
        }

        assertNull(users.lastProfile);
    }

    @Test
    @DisplayName("pengguna yang sudah dihapus dijawab 401")
    void deletedUserIsUnauthorized() {
        users.changedRows = 0;

        assertEquals(HttpStatus.UNAUTHORIZED, statusOf(() ->
                authService.updateProfile(principal, new UpdateProfileRequest("Pras", null))));
    }

    // ---------- kata sandi ----------

    @Test
    @DisplayName("kata sandi lama yang salah dijawab 400, BUKAN 401 yang membuat klien keluar")
    void wrongCurrentPasswordIsBadRequest() {
        users.storedHash = Passwords.hash("sandi-lama-benar");

        assertEquals(HttpStatus.BAD_REQUEST, statusOf(() ->
                authService.changePassword(principal, new ChangePasswordRequest("tebakan-salah", "Sandi-Baru-123"))));

        assertNull(users.newHash);
    }

    @Test
    @DisplayName("kata sandi lama yang benar mengganti hash dengan sandi baru")
    void correctCurrentPasswordReplacesHash() {
        users.storedHash = Passwords.hash("sandi-lama-benar");

        assertEquals("OK", authService.changePassword(principal,
                new ChangePasswordRequest("sandi-lama-benar", "Sandi-Baru-123")).status());

        assertTrue(Passwords.verify("Sandi-Baru-123", users.newHash));
    }

    @Test
    @DisplayName("sandi baru yang lemah, memuat nama pengguna, atau sama dengan yang lama ditolak 400 tanpa mengganti hash")
    void weakNewPasswordIsRejected() {
        users.storedHash = Passwords.hash("Sandi-Lama-1");

        ApiException weak = assertThrows(ApiException.class,
                () -> authService.changePassword(principal, new ChangePasswordRequest("Sandi-Lama-1", "sandibaru123")));
        assertEquals(HttpStatus.BAD_REQUEST, weak.status());
        assertEquals(PasswordPolicy.REQUIREMENTS, weak.getMessage());
        assertEquals(PasswordPolicy.ERROR_CODE, weak.errorCode());

        ApiException named = assertThrows(ApiException.class,
                () -> authService.changePassword(principal, new ChangePasswordRequest("Sandi-Lama-1", "Oo_admin-2026")));
        assertEquals(PasswordPolicy.CONTAINS_USERNAME, named.getMessage());

        ApiException same = assertThrows(ApiException.class,
                () -> authService.changePassword(principal, new ChangePasswordRequest("Sandi-Lama-1", "Sandi-Lama-1")));
        assertEquals("Kata sandi baru harus berbeda dari yang lama.", same.getMessage());

        // Sandi lama salah: jawabannya tetap "salah", bukan aturan sandi baru.
        ApiException wrong = assertThrows(ApiException.class,
                () -> authService.changePassword(principal, new ChangePasswordRequest("tebakan", "lemah")));
        assertEquals("Kata sandi saat ini salah.", wrong.getMessage());

        assertNull(users.newHash);
        assertTrue(assistantDatabase.statementsContaining("UPDATE assistant_sessions").isEmpty());
    }

    @Test
    @DisplayName("ganti kata sandi mencabut semua Open Assistant yang tersambung; sandi lama salah tidak")
    void passwordChangeRevokesAssistantSessions() {
        users.storedHash = Passwords.hash("sandi-lama-benar");

        statusOf(() -> authService.changePassword(principal, new ChangePasswordRequest("salah", "Sandi-Baru-123")));
        assertTrue(assistantDatabase.statementsContaining("UPDATE assistant_sessions").isEmpty());

        authService.changePassword(principal, new ChangePasswordRequest("sandi-lama-benar", "Sandi-Baru-123"));

        assertEquals(1, assistantDatabase.statementsContaining("UPDATE assistant_sessions SET revoked_at").size());
        assertEquals("password_changed", assistantDatabase.lastArguments().getFirst());

        // V18: sesi dasbor orang ini di peramban lain juga berakhir.
        assertTrue(dashboardDatabase.argumentsOf("UPDATE dashboard_sessions SET revoked_at").contains("password_changed"));
    }

    @Test
    @DisplayName("V19: akun Windows AD tidak bisa masuk lokal (jawabannya sama dengan sandi salah) atau mengganti sandi di sini")
    void adAccountsHaveNoLocalPassword() {
        users.storeLoginRow(true, null);
        users.loginRow.put("authProvider", "AD");
        ApiException local = assertThrows(ApiException.class, () -> authService.login(new LoginRequest("OO_Admin", "apa-saja")));
        assertEquals(HttpStatus.UNAUTHORIZED, local.status());
        assertEquals("Nama pengguna atau kata sandi salah.", local.getMessage());
        assertTrue(!users.loginRecorded);

        users.provider = "AD";
        ApiException change = assertThrows(ApiException.class,
                () -> authService.changePassword(principal, new ChangePasswordRequest("apa-saja", "Sandi-Baru-123")));
        assertEquals(HttpStatus.BAD_REQUEST, change.status());
        assertTrue(change.getMessage().contains("diganti di Windows"));
        assertEquals(null, users.newHash);
    }

    @Test
    @DisplayName("V18: masuk dengan client=dashboard → token terikat sesi dasbor; tanpa itu token biasa seperti dulu")
    void dashboardLoginCreatesSession() {
        users.storeLoginRow(true, Passwords.hash(ADMIN_PASSWORD));

        LoginResponse dashboard = authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD, "dashboard"), "Mozilla/5.0");
        OpenOrchestratorPrincipal dashboardPrincipal = jwtService.parsePrincipal(dashboard.token());
        assertTrue(dashboardPrincipal.isDashboard());
        assertEquals(1, dashboardDatabase.statementsContaining("INSERT INTO dashboard_sessions").size());
        assertTrue(dashboardDatabase.argumentsOf("INSERT INTO dashboard_sessions").contains(dashboardPrincipal.dashboardSessionId()));
        assertTrue(dashboardDatabase.argumentsOf("INSERT INTO dashboard_sessions").contains("Mozilla/5.0"));

        LoginResponse studio = authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD));
        assertTrue(!jwtService.parsePrincipal(studio.token()).isDashboard(), "Studio, robot, alat lain: token biasa");
        assertEquals(1, dashboardDatabase.statementsContaining("INSERT INTO dashboard_sessions").size());
    }

    // ---------- V34: wajib ganti kata sandi ----------

    @Test
    @DisplayName("V34: wajib ganti sandi → klien selain dasbor ditolak 403 (sesudah sandinya benar); dasbor diberi token bertanda")
    void mustChangePasswordAtLogin() {
        users.storeLoginRow(true, Passwords.hash(ADMIN_PASSWORD));
        users.loginRow.put("mustChangePassword", true);

        ApiException wrong = assertThrows(ApiException.class, () -> authService.login(new LoginRequest("OO_Admin", "salah")));
        assertEquals(HttpStatus.UNAUTHORIZED, wrong.status(), "sandi salah tetap jawaban yang sama");

        ApiException studio = assertThrows(ApiException.class,
                () -> authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD)));
        assertEquals(HttpStatus.FORBIDDEN, studio.status());
        assertEquals("PASSWORD_CHANGE_REQUIRED", studio.errorCode());
        assertTrue(studio.getMessage().contains("dasbor"));
        assertFalse(users.loginRecorded, "belum dihitung sebagai masuk");

        LoginResponse dashboard = authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD, "dashboard"), "Mozilla/5.0");
        assertTrue(dashboard.mustChangePassword());
        assertTrue(jwtService.parsePrincipal(dashboard.token()).isDashboard());

        users.loginRow.put("mustChangePassword", false);
        assertFalse(authService.login(new LoginRequest("OO_Admin", ADMIN_PASSWORD)).mustChangePassword());
    }

    @Test
    @DisplayName("V34: ganti sandi sendiri melepas tanda wajib ganti; sandi lama salah tidak")
    void changingPasswordClearsTheFlag() {
        users.storedHash = Passwords.hash("Sementara-1");

        statusOf(() -> authService.changePassword(principal, new ChangePasswordRequest("salah", "Sandi-Baru-123")));
        assertFalse(users.mustChangeCleared);

        authService.changePassword(principal, new ChangePasswordRequest("Sementara-1", "Sandi-Baru-123"));
        assertTrue(users.mustChangeCleared);
    }

    // ---------- alat ----------

    private static HttpStatus statusOf(Executable action) {
        return assertThrows(ApiException.class, action).status();
    }

    /**
     * Hash PBKDF2 yang sah tapi dengan putaran di bawah standar sekarang —
     * bentuk hash lama yang harus di-hash ulang begitu pemiliknya masuk.
     */
    private static String weakHashOf(String password) {
        int weakIterations = 1000;
        byte[] salt = new byte[16];

        try {
            PBEKeySpec spec = new PBEKeySpec(password.toCharArray(), salt, weakIterations, 256);
            byte[] hash = SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).getEncoded();

            return "pbkdf2-sha256$" + weakIterations + "$" + Base64.getEncoder().encodeToString(salt)
                    + "$" + Base64.getEncoder().encodeToString(hash);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    /** Mencatat apa yang diminta layanan, tanpa basis data. */
    private static final class FakeUserRepository extends UserRepository {

        Map<String, Object> loginRow;
        boolean loginRecorded;
        String storedHash;
        String newHash;
        String provider = "LOCAL";
        String[] lastProfile;
        int changedRows = 1;

        FakeUserRepository() {
            super(null);
        }

        void storeLoginRow(boolean active, String passwordHash) {
            loginRow = new HashMap<>();
            loginRow.put("id", UUID.randomUUID().toString());
            loginRow.put("username", "OO_Admin");
            loginRow.put("passwordHash", passwordHash);
            loginRow.put("displayName", "OpenOrchestrator Administrator");
            loginRow.put("role", "Administrator");
            loginRow.put("isActive", active);
            loginRow.put("tenantId", UUID.randomUUID().toString());
            loginRow.put("tenantName", "default");
        }

        @Override
        public Optional<Map<String, Object>> findForLogin(String username) {
            return Optional.ofNullable(loginRow);
        }

        @Override
        public void recordLogin(UUID userId) {
            loginRecorded = true;
        }

        @Override
        public int updateProfile(UUID userId, UUID tenantId, String displayName, String email) {
            if (changedRows > 0) lastProfile = new String[] { displayName, email };
            return changedRows;
        }

        @Override
        public Optional<Map<String, Object>> findProfile(UUID userId, UUID tenantId) {
            return Optional.of(Map.of("username", "OO_Admin"));
        }

        @Override
        public Optional<String> findPasswordHash(UUID userId) {
            return Optional.ofNullable(storedHash);
        }

        @Override
        public Optional<Map<String, Object>> findAuthIdentity(UUID tenantId, String username) {
            return Optional.of(Map.of("authProvider", provider));
        }

        @Override
        public void updatePasswordHash(UUID userId, String passwordHash) {
            newHash = passwordHash;
        }

        boolean mustChangeCleared;

        @Override
        public void clearMustChangePassword(UUID userId) {
            mustChangeCleared = true;
        }

        @Override
        public Optional<UserAccess> findAccess(UUID userId, UUID tenantId) {
            return Optional.empty();
        }
    }
}
