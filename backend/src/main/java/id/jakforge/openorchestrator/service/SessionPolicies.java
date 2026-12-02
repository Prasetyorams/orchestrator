package id.jakforge.openorchestrator.service;

import id.jakforge.openorchestrator.common.ApiException;

import java.util.List;
import java.util.Locale;

/**
 * Kebijakan sesi Windows sesudah job selesai (V23): {@code Logoff} — Robot
 * Agent me-log off sesi yang dibuatnya sendiri — atau {@code KeepLoggedIn}.
 *
 * <p>Robot punya kebijakan bawaan ({@code robots.session_policy}, V8). Pemicu
 * dan Start Job boleh menimpanya; {@code Inherited} (disimpan NULL) berarti
 * ikut robot. Job hasil pemicu mewarisi kebijakan pemicunya saat dibuat.
 */
public final class SessionPolicies {

    public static final String LOGOFF = "Logoff";
    public static final String KEEP_LOGGED_IN = "KeepLoggedIn";
    public static final String INHERITED = "Inherited";

    private static final List<String> STORED = List.of(LOGOFF, KEEP_LOGGED_IN);

    private SessionPolicies() {
    }

    /**
     * Pilihan per pemicu atau per job, dalam bentuk yang disimpan.
     *
     * @return null untuk kosong dan {@code Inherited}; ejaan bebas dibakukan
     * @throws ApiException 400 untuk yang tidak dikenal
     */
    public static String storedOverride(String text) {
        if (text == null || text.isBlank()) return null;

        String wanted = text.trim();
        if (INHERITED.equalsIgnoreCase(wanted)) return null;

        for (String policy : STORED) {
            if (policy.toLowerCase(Locale.ROOT).equals(wanted.toLowerCase(Locale.ROOT))) return policy;
        }

        throw ApiException.badRequest("Kebijakan sesi tidak dikenal: '" + wanted
                + "'. Pilih Inherited, Logoff, atau KeepLoggedIn.");
    }

    /** Yang dikirim ke Robot Agent saat klaim: job (pemicu/Start Job), lalu robot, lalu Logoff. */
    public static String effective(String jobPolicy, String robotPolicy) {
        // List.of(...).contains(null) melempar NullPointerException.
        if (jobPolicy != null && STORED.contains(jobPolicy)) return jobPolicy;
        if (robotPolicy != null && STORED.contains(robotPolicy)) return robotPolicy;
        return LOGOFF;
    }
}
