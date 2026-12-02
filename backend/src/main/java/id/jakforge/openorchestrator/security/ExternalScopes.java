package id.jakforge.openorchestrator.security;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * Scope aplikasi eksternal (V27). Setiap endpoint /api/external/v1 menuntut
 * satu scope; tidak ada scope yang diberikan otomatis.
 */
public final class ExternalScopes {

    public static final String PROCESSES_READ = "processes:read";
    public static final String JOBS_READ = "jobs:read";
    public static final String JOBS_CREATE = "jobs:create";
    public static final String JOBS_CANCEL = "jobs:cancel";
    public static final String FOLDERS_READ = "folders:read";

    /** Urutan tampil di dasbor. */
    public static final List<String> ALL = List.of(PROCESSES_READ, JOBS_READ, JOBS_CREATE, JOBS_CANCEL, FOLDERS_READ);

    private ExternalScopes() {
    }

    /**
     * Scope dipisah spasi seperti di OAuth ({@code "jobs:create jobs:read"}).
     *
     * @throws IllegalArgumentException kalau ada scope yang tidak dikenal
     */
    public static Set<String> parse(String text) {
        Set<String> scopes = new LinkedHashSet<>();
        if (text == null || text.isBlank()) return scopes;

        for (String scope : text.trim().split("\s+")) {
            if (!ALL.contains(scope)) throw new IllegalArgumentException(scope);
            scopes.add(scope);
        }

        return scopes;
    }

    /** Bentuk OAuth: dipisah spasi, urutan baku. */
    public static String format(Set<String> scopes) {
        return String.join(" ", ALL.stream().filter(scopes::contains).toList());
    }
}
