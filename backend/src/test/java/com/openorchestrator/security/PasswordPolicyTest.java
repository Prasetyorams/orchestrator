package com.openorchestrator.security;

import com.openorchestrator.common.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

/** Syarat kata sandi baru akun lokal. */
class PasswordPolicyTest {

    private static final String REQUIREMENTS = PasswordPolicy.REQUIREMENTS;

    @Test
    @DisplayName("minimal 8 karakter dengan huruf besar, huruf kecil, angka, dan simbol")
    void requiresAllFourKinds() {
        assertNull(PasswordPolicy.problemOf("Sandi-123", "budi"));
        assertNull(PasswordPolicy.problemOf("Ab1!efgh", null), "tepat 8 karakter");

        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("Ab1!efg", null), "7 karakter");
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("sandi-123", null), "tanpa huruf besar");
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("SANDI-123", null), "tanpa huruf kecil");
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("Sandi-abc", null), "tanpa angka");
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("Sandi1234", null), "tanpa simbol");
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("", null));
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf(null, null));
    }

    @Test
    @DisplayName("spasi boleh dipakai tapi bukan simbol; panjang dihitung per karakter, bukan per char UTF-16")
    void spacesAndUnicode() {
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("Sandi 1234", null), "spasi bukan simbol");
        assertNull(PasswordPolicy.problemOf("Sandi 12 #", null), "spasi boleh ada di dalam sandi");
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("Sandi\t1234", null), "tab bukan simbol");

        // Huruf beraksen dihitung sebagai huruf; € dan emoji sebagai simbol.
        assertNull(PasswordPolicy.problemOf("Ésandi1€", null));
        // "A1a" + 3 emoji = 9 char UTF-16 tapi 6 karakter: tetap terlalu pendek.
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("A1a😀😀😀", null));
        assertNull(PasswordPolicy.problemOf("Aa1😀xyzw", null));
    }

    @Test
    @DisplayName("tidak boleh memuat nama pengguna (huruf besar/kecil sama); nama < 3 karakter tidak diperiksa")
    void mustNotContainUsername() {
        assertEquals(PasswordPolicy.CONTAINS_USERNAME, PasswordPolicy.problemOf("Budi-2026!", "budi"));
        assertEquals(PasswordPolicy.CONTAINS_USERNAME, PasswordPolicy.problemOf("x#9OO_ADMINy", "OO_Admin"));
        assertNull(PasswordPolicy.problemOf("Budi-2026!", "andi"));
        assertNull(PasswordPolicy.problemOf("Abc-2026!", "ab"), "nama 2 karakter tidak diperiksa");

        // Sandi lemah dilaporkan sebagai lemah dulu, bukan karena memuat namanya.
        assertEquals(REQUIREMENTS, PasswordPolicy.problemOf("budi", "budi"));
    }

    @Test
    @DisplayName("require menjawab 400 dengan errorCode PASSWORD_TOO_WEAK")
    void requireThrowsBadRequest() {
        ApiException e = assertThrows(ApiException.class, () -> PasswordPolicy.require("pendek", "budi"));
        assertEquals(HttpStatus.BAD_REQUEST, e.status());
        assertEquals(REQUIREMENTS, e.getMessage());
        assertEquals("PASSWORD_TOO_WEAK", e.errorCode());

        assertDoesNotThrow(() -> PasswordPolicy.require("Sandi-123", "budi"));
    }
}
