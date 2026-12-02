package id.jakforge.openorchestrator.security;

import org.springframework.security.crypto.bcrypt.BCrypt;

import java.security.SecureRandom;
import java.util.Base64;

/**
 * Client ID dan client secret aplikasi eksternal (V27).
 *
 * <p>Keduanya acak dari {@link SecureRandom}. Secret-nya 32 bita (256 bit) dan
 * hanya disimpan sebagai BCrypt (kekuatan 12) — sekali ditampilkan saat dibuat
 * atau diganti, tidak bisa diambil lagi. Sengaja bukan bean
 * {@code PasswordEncoder} (lihat SecurityConfig): kata sandi pengguna tetap
 * PBKDF2 di {@link Passwords}, dan hash secret tidak boleh tertukar dengannya.
 */
public final class ClientSecrets {

    public static final String CLIENT_ID_PREFIX = "oo_app_";
    public static final String SECRET_PREFIX = "oo_cs_";
    static final int BCRYPT_STRENGTH = 12;

    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder URL = Base64.getUrlEncoder().withoutPadding();

    /** Hash pembanding untuk client ID yang tidak dikenal: jawabannya butuh waktu yang sama. */
    private static final String DUMMY_HASH = BCrypt.hashpw("tidak-dipakai", BCrypt.gensalt(BCRYPT_STRENGTH, RANDOM));

    private ClientSecrets() {
    }

    public static String newClientId() {
        return CLIENT_ID_PREFIX + random(16);
    }

    public static String newSecret() {
        return SECRET_PREFIX + random(32);
    }

    public static String hash(String secret) {
        return BCrypt.hashpw(secret, BCrypt.gensalt(BCRYPT_STRENGTH, RANDOM));
    }

    /** Cocok atau tidak; hash null (aplikasi tak dikenal/terhapus) tetap menghabiskan waktu satu BCrypt. */
    public static boolean matches(String secret, String hash) {
        if (secret == null || secret.isEmpty() || secret.length() > 100) {
            BCrypt.checkpw("tidak-dipakai", DUMMY_HASH);
            return false;
        }

        try {
            return BCrypt.checkpw(secret, hash == null ? DUMMY_HASH : hash) && hash != null;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static String random(int bytes) {
        byte[] value = new byte[bytes];
        RANDOM.nextBytes(value);
        return URL.encodeToString(value);
    }
}
