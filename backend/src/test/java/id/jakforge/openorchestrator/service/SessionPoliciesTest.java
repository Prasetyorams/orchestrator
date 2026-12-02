package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.common.ApiException;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;

class SessionPoliciesTest {

    @Test
    @DisplayName("pilihan per pemicu/job: kosong dan Inherited disimpan null, ejaan bebas dibakukan")
    void storedOverride() {
        assertNull(SessionPolicies.storedOverride(null));
        assertNull(SessionPolicies.storedOverride(" "));
        assertNull(SessionPolicies.storedOverride("inherited"));
        assertEquals("Logoff", SessionPolicies.storedOverride(" logoff "));
        assertEquals("KeepLoggedIn", SessionPolicies.storedOverride("KEEPLOGGEDIN"));

        ApiException error = assertThrows(ApiException.class, () -> SessionPolicies.storedOverride("Lock"));
        assertEquals(HttpStatus.BAD_REQUEST, error.status());
        assertEquals("Kebijakan sesi tidak dikenal: 'Lock'. Pilih Inherited, Logoff, atau KeepLoggedIn.",
                error.getMessage());
    }

    @Test
    @DisplayName("yang berlaku di klaim: job, lalu robot, lalu Logoff")
    void effective() {
        assertEquals("KeepLoggedIn", SessionPolicies.effective("KeepLoggedIn", "Logoff"));
        assertEquals("Logoff", SessionPolicies.effective("Logoff", "KeepLoggedIn"));
        assertEquals("KeepLoggedIn", SessionPolicies.effective(null, "KeepLoggedIn"));
        assertEquals("Logoff", SessionPolicies.effective(null, null));
        assertEquals("Logoff", SessionPolicies.effective(null, "aneh"));
    }
}
