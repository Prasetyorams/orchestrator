package com.openorchestrator.repository;

import com.openorchestrator.common.Uuids;
import com.openorchestrator.model.RoleNames;
import com.openorchestrator.model.UserAccess;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Pengguna.
 *
 * <p>Kolom {@code password_hash} hanya ikut pada dua metode — {@link
 * #findForLogin(String)} dan {@link #findPasswordHash(UUID)} — dan tidak pada
 * daftar mana pun. Ringkasan yang bocor masih bisa ditebak di luar sini tanpa
 * batas percobaan dan tanpa ada yang tahu.
 */
@Repository
@RequiredArgsConstructor
public class UserRepository {

    private final Database database;

    // -----------------------------------------------------------------
    // Masuk
    // -----------------------------------------------------------------

    /** Pengguna beserta hash kata sandinya, untuk memeriksa login. authProvider AD = tidak boleh masuk lokal. */
    public Optional<Map<String, Object>> findForLogin(String username) {
        return database.queryRow("""
                SELECT u.id, u.username, u.password_hash, u.display_name, u.role, u.roles, u.is_active, u.auth_provider,
                       u.must_change_password, t.id AS tenant_id, t.name AS tenant_name
                  FROM users u
                  JOIN tenants t ON t.id = u.tenant_id
                 WHERE u.username = ?
                """, username);
    }

    public Optional<String> findPasswordHash(UUID userId) {
        return database.queryScalar("SELECT password_hash FROM users WHERE id = ?", userId).map(String::valueOf);
    }

    public void recordLogin(UUID userId) {
        database.update("UPDATE users SET last_login_at = now() WHERE id = ?", userId);
    }

    public void updatePasswordHash(UUID userId, String passwordHash) {
        database.update("UPDATE users SET password_hash = ? WHERE id = ?", passwordHash, userId);
    }

    public void updatePasswordHashByUsername(UUID tenantId, String username, String passwordHash) {
        database.update("UPDATE users SET password_hash = ? WHERE tenant_id = ? AND username = ?",
                passwordHash, tenantId, username);
    }

    /**
     * Wajib ganti sandi saat masuk berikutnya (V34) — dipasang atau dilepas pengelola.
     * Hanya akun lokal: akun Windows AD tidak punya sandi di sini.
     *
     * @return 1 kalau nilainya BERUBAH, 0 kalau sudah begitu (atau bukan akun lokal)
     */
    public int setMustChangePassword(UUID tenantId, String username, boolean value) {
        return database.update("""
                UPDATE users SET must_change_password = ?
                 WHERE tenant_id = ? AND username = ? AND auth_provider = 'LOCAL' AND must_change_password <> ?
                """, value, tenantId, username, value);
    }

    /** Pemiliknya sudah mengganti sandinya sendiri. */
    public void clearMustChangePassword(UUID userId) {
        database.update("UPDATE users SET must_change_password = FALSE WHERE id = ?", userId);
    }

    // -----------------------------------------------------------------
    // Akun Windows AD (V19)
    // -----------------------------------------------------------------

    private static final String AD_LOGIN_COLUMNS = """
            SELECT u.id, u.username, u.display_name, u.role, u.roles, u.is_active, u.ad_username, u.ad_object_guid,
                   t.id AS tenant_id, t.name AS tenant_name
              FROM users u
              JOIN tenants t ON t.id = u.tenant_id
            """;

    /** Pengguna AD yang identitas STABIL-nya (objectGUID) ini — paling banyak satu (uq_users_ad_guid). */
    public Optional<Map<String, Object>> findAdUserByGuid(UUID objectGuid) {
        return database.queryRows(AD_LOGIN_COLUMNS + " WHERE u.auth_provider = 'AD' AND u.ad_object_guid = ?", objectGuid)
                .stream().findFirst();
    }

    /** Pengguna AD yang didaftarkan dengan nama AD ini — paling banyak satu (uq_users_ad_username). */
    public Optional<Map<String, Object>> findAdUserByAdUsername(String adUsername) {
        return database.queryRows(AD_LOGIN_COLUMNS + " WHERE u.auth_provider = 'AD' AND lower(u.ad_username) = lower(?)",
                adUsername).stream().findFirst();
    }

    /**
     * Tautkan identitas AD — HANYA kalau belum ada tautan (ad_object_guid
     * null). Dipakai saat masuk pertama untuk pengguna yang didaftarkan tanpa
     * akun layanan; dua masuk bersamaan tidak bisa menautkan dua identitas.
     */
    public boolean linkAdIdentityIfUnlinked(UUID userId, UUID objectGuid, String directory, String adUsername) {
        return database.update("""
                UPDATE users SET ad_object_guid = ?, ad_directory = ?, ad_username = ?, ad_linked_at = now()
                 WHERE id = ? AND auth_provider = 'AD' AND ad_object_guid IS NULL
                """, objectGuid, directory, adUsername, userId) == 1;
    }

    /** Nama AD diganti di direktori, identitasnya (GUID) sama. */
    public void updateAdUsername(UUID userId, String adUsername) {
        database.update("UPDATE users SET ad_username = ? WHERE id = ? AND auth_provider = 'AD'", adUsername, userId);
    }

    /** Metode masuk dan identitas AD seorang pengguna: authProvider, adUsername, adObjectGuid, isActive, mustChangePassword. */
    public Optional<Map<String, Object>> findAuthIdentity(UUID tenantId, String username) {
        return database.queryRow("""
                SELECT auth_provider, ad_username, ad_object_guid, is_active, must_change_password
                  FROM users WHERE tenant_id = ? AND username = ?
                """, tenantId, username);
    }

    /** Pengguna (internal) yang sudah memakai identitas AD ini, selain {@code exceptUsername}. */
    public Optional<String> findUsernameUsingAdIdentity(String adUsername, UUID objectGuid, UUID tenantId,
                                                        String exceptUsername) {
        return database.queryScalar("""
                SELECT username FROM users
                 WHERE auth_provider = 'AD'
                   AND (lower(ad_username) = lower(?) OR (CAST(? AS uuid) IS NOT NULL AND ad_object_guid = ?))
                   AND NOT (tenant_id = ? AND username = ?)
                 LIMIT 1
                """, adUsername, objectGuid, objectGuid, tenantId, exceptUsername == null ? "" : exceptUsername)
                .map(String::valueOf);
    }

    /**
     * Jadikan pengguna akun AD: sandi lokal DIHAPUS (tidak ada lagi masuk
     * lokal), identitas AD diisi. {@code objectGuid} null = ditautkan saat
     * masuk pertama.
     */
    public void setAdIdentity(UUID tenantId, String username, String adUsername, UUID objectGuid, String directory,
                              String updatedBy) {
        database.update("""
                UPDATE users
                   SET auth_provider = 'AD', password_hash = NULL, must_change_password = FALSE,
                       ad_username = ?, ad_object_guid = ?,
                       ad_directory = ?, ad_linked_at = CASE WHEN CAST(? AS uuid) IS NULL THEN NULL ELSE now() END,
                       updated_at = now(), updated_by = ?
                 WHERE tenant_id = ? AND username = ?
                """, adUsername, objectGuid, objectGuid == null ? null : directory, objectGuid, updatedBy, tenantId, username);
    }

    /** Kembalikan ke akun lokal dengan sandi baru; identitas AD dilepas. */
    public void setLocalIdentity(UUID tenantId, String username, String passwordHash, String updatedBy) {
        database.update("""
                UPDATE users
                   SET auth_provider = 'LOCAL', password_hash = ?, ad_username = NULL, ad_object_guid = NULL,
                       ad_directory = NULL, ad_linked_at = NULL, updated_at = now(), updated_by = ?
                 WHERE tenant_id = ? AND username = ?
                """, passwordHash, updatedBy, tenantId, username);
    }

    /** Lepas tautan AD: nama AD tetap, GUID dikosongkan — ditautkan lagi saat masuk berikutnya atau saat didaftarkan ulang. */
    public int unlinkAdIdentity(UUID tenantId, String username, String updatedBy) {
        return database.update("""
                UPDATE users
                   SET ad_object_guid = NULL, ad_directory = NULL, ad_linked_at = NULL, updated_at = now(), updated_by = ?
                 WHERE tenant_id = ? AND username = ? AND auth_provider = 'AD'
                """, updatedBy, tenantId, username);
    }

    /** Penyewa pemilik nama pengguna itu — untuk mencatat masuk, saat belum ada token. */
    public Optional<UUID> findTenantIdByUsername(String username) {
        return database.queryScalar("SELECT tenant_id FROM users WHERE username = ? LIMIT 1", username)
                .map(Uuids::fromColumn);
    }

    // -----------------------------------------------------------------
    // Pengguna
    // -----------------------------------------------------------------

    public Optional<Map<String, Object>> findProfile(UUID userId, UUID tenantId) {
        return database.queryRow("""
                SELECT u.id, u.username, u.display_name, u.email, u.role, u.roles, u.is_active, u.must_change_password,
                       u.created_at, u.last_login_at, t.name AS tenant_name,
                       t.display_name AS tenant_display_name
                  FROM users u
                  JOIN tenants t ON t.id = u.tenant_id
                 WHERE u.id = ? AND u.tenant_id = ?
                """, userId, tenantId);
    }

    /**
     * Profil yang diubah pemiliknya sendiri.
     *
     * <p>Terpisah dari {@link #update}, yang juga menulis peran dan status
     * aktif: memakainya di sini berarti satu medan yang lupa disaring cukup
     * untuk membuat siapa pun menjadi Administrator.
     *
     * <p>Tanpa COALESCE, berbeda dengan update: surel yang dikosongkan
     * memang dimaksudkan untuk dihapus.
     */
    public int updateProfile(UUID userId, UUID tenantId, String displayName, String email) {
        return database.update("""
                UPDATE users
                   SET display_name = ?,
                       email = ?
                 WHERE id = ? AND tenant_id = ?
                """, displayName, email, userId, tenantId);
    }

    /**
     * {@code folders}: nama folder bersama tempat penggunanya ditugaskan, supaya
     * halaman pengguna bisa menunjukkan siapa melihat apa tanpa membuka setiap
     * folder satu per satu.
     */
    public List<Map<String, Object>> findAll(UUID tenantId) {
        return database.queryRows("""
                SELECT id, username, display_name, email, role, roles, is_active, must_change_password, created_at, last_login_at,
                       auth_provider, ad_username, ad_object_guid, ad_linked_at, created_by, updated_at, updated_by,
                       (SELECT array_agg(f.name ORDER BY lower(f.name))
                          FROM folder_users fu JOIN folders f ON f.id = fu.folder_id
                         WHERE fu.user_id = users.id) AS folders
                  FROM users
                 WHERE tenant_id = ?
                 ORDER BY username
                """, tenantId);
    }

    public boolean existsByUsername(UUID tenantId, String username) {
        return database.exists("SELECT count(*) FROM users WHERE tenant_id = ? AND username = ?",
                tenantId, username);
    }

    public Optional<UUID> findIdByUsername(UUID tenantId, String username) {
        return database.queryScalar("SELECT id FROM users WHERE tenant_id = ? AND username = ?", tenantId, username)
                .map(Uuids::fromColumn);
    }

    /**
     * COALESCE: medan yang tidak dikirim tidak menghapus nilai yang sudah ada.
     *
     * @param roles null = peran tidak diganti; selain itu urutan simpan dari {@link RoleNames#ordered}
     */
    public void update(UUID tenantId, String username, String displayName, String email,
                       List<String> roles, boolean active, String updatedBy) {
        database.update("""
                UPDATE users
                   SET display_name = COALESCE(?, display_name),
                       email = COALESCE(?, email),
                       role = COALESCE(?, role),
                       roles = COALESCE(CAST(? AS text[]), roles),
                       is_active = ?,
                       updated_at = now(),
                       updated_by = COALESCE(?, updated_by)
                 WHERE tenant_id = ? AND username = ?
                """, displayName, email, primaryOf(roles), arrayOf(roles), active, updatedBy, tenantId, username);
    }

    /** @param roles paling sedikit satu, urutan simpan dari {@link RoleNames#ordered} */
    public void insert(UUID tenantId, String username, String passwordHash, String displayName,
                       String email, List<String> roles, boolean active, String createdBy) {
        database.update("""
                INSERT INTO users (id, tenant_id, username, password_hash, display_name,
                                   email, role, roles, is_active, created_at, created_by)
                VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS text[]), ?, now(), ?)
                """, UUID.randomUUID(), tenantId, username, passwordHash, displayName, email, primaryOf(roles),
                arrayOf(roles), active, createdBy);
    }

    /** Pengguna AD baru (V19): tanpa sandi lokal. {@code objectGuid} null = ditautkan saat masuk pertama. */
    public void insertAd(UUID tenantId, String username, String adUsername, UUID objectGuid, String directory,
                         String displayName, String email, List<String> roles, boolean active, String createdBy) {
        database.update("""
                INSERT INTO users (id, tenant_id, username, password_hash, display_name, email, role, roles, is_active,
                                   created_at, created_by, auth_provider, ad_username, ad_object_guid, ad_directory,
                                   ad_linked_at)
                VALUES (?, ?, ?, NULL, ?, ?, ?, CAST(? AS text[]), ?, now(), ?, 'AD', ?, ?, ?,
                        CASE WHEN CAST(? AS uuid) IS NULL THEN NULL ELSE now() END)
                """, UUID.randomUUID(), tenantId, username, displayName, email, primaryOf(roles), arrayOf(roles), active,
                createdBy, adUsername, objectGuid, objectGuid == null ? null : directory, objectGuid);
    }

    /** Peran utama (users.role) = yang pertama; null kalau peran tidak diganti. */
    private static String primaryOf(List<String> roles) {
        return roles == null || roles.isEmpty() ? null : roles.getFirst();
    }

    /** Larik untuk users.roles; null kalau peran tidak diganti. */
    private static String[] arrayOf(List<String> roles) {
        return roles == null || roles.isEmpty() ? null : roles.toArray(String[]::new);
    }

    public int deleteByUsername(UUID tenantId, String username) {
        return database.update("DELETE FROM users WHERE tenant_id = ? AND username = ?", tenantId, username);
    }

    // -----------------------------------------------------------------
    // Peran pengguna
    // -----------------------------------------------------------------

    /**
     * Peran seseorang SAAT INI dan izinnya — bukan peran yang tertulis di
     * tokennya. Izinnya gabungan baris SEMUA perannya (V35); peran yang barisnya
     * tidak ada tidak menyumbang apa-apa, dan pengguna tanpa satu pun baris peran
     * tetap ditemukan dengan izin kosong.
     */
    public Optional<UserAccess> findAccess(UUID userId, UUID tenantId) {
        return database.query("""
                SELECT u.roles, u.is_active,
                       (SELECT string_agg(r.permissions, ',')
                          FROM roles r
                         WHERE r.tenant_id = u.tenant_id AND r.name = ANY (u.roles)) AS permissions,
                       u.must_change_password
                  FROM users u
                 WHERE u.id = ? AND u.tenant_id = ?
                """, (rs, rowNumber) -> new UserAccess(rolesOf(rs.getArray(1)), rs.getBoolean(2), rs.getString(3),
                        rs.getBoolean(4)),
                userId, tenantId).stream().findFirst();
    }

    /** Semua peran pengguna itu (yang pertama peran utamanya), atau kosong kalau penggunanya tidak ada. */
    public Optional<List<String>> findRoles(UUID tenantId, String username) {
        return database.query("SELECT roles FROM users WHERE tenant_id = ? AND username = ?",
                (rs, rowNumber) -> rolesOf(rs.getArray(1)), tenantId, username).stream().findFirst();
    }

    private static List<String> rolesOf(java.sql.Array array) throws java.sql.SQLException {
        return array == null ? List.of() : RoleNames.listOf(array.getArray(), null);
    }

    public boolean isAdministrator(UUID tenantId, String username) {
        return database.exists("""
                SELECT count(*) FROM users
                 WHERE tenant_id = ? AND username = ? AND CAST(? AS text) = ANY (roles)
                """, tenantId, username, RoleNames.ADMINISTRATOR);
    }

    /** Aktif, memegang peran Administrator — untuk penjagaan "Administrator terakhir". */
    public boolean isActiveAdministrator(UUID tenantId, String username) {
        return database.exists("""
                SELECT count(*) FROM users
                 WHERE tenant_id = ? AND username = ? AND CAST(? AS text) = ANY (roles) AND is_active
                """, tenantId, username, RoleNames.ADMINISTRATOR);
    }

    public long countActiveAdministrators(UUID tenantId) {
        return database.count("""
                SELECT count(*) FROM users
                 WHERE tenant_id = ? AND CAST(? AS text) = ANY (roles) AND is_active
                """, tenantId, RoleNames.ADMINISTRATOR);
    }

    /** Pengguna yang memegang peran itu, sebagai peran utama maupun tambahan. */
    public long countByRole(UUID tenantId, String role) {
        return database.count("SELECT count(*) FROM users WHERE tenant_id = ? AND CAST(? AS text) = ANY (roles)",
                tenantId, role);
    }

    /**
     * Pengguna menyimpan NAMA perannya, jadi ganti nama peran ikut mengganti milik
     * mereka — di larik semua peran maupun di peran utamanya. Posisinya di larik
     * tidak berubah, jadi peran utama tetap yang pertama.
     */
    public int replaceRole(UUID tenantId, String oldRole, String newRole) {
        return database.update("""
                UPDATE users
                   SET roles = array_replace(roles, CAST(? AS text), CAST(? AS text)),
                       role = CASE WHEN role = ? THEN ? ELSE role END
                 WHERE tenant_id = ? AND CAST(? AS text) = ANY (roles)
                """, oldRole, newRole, oldRole, newRole, tenantId, oldRole);
    }
}
