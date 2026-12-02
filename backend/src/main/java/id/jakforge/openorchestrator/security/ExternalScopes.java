package id.jakforge.openorchestrator.security;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Scope aplikasi eksternal, bentuk UiPath Orchestrator (V28): {@code OR.<Sumber>}
 * = baca dan tulis, {@code OR.<Sumber>.Read}, {@code OR.<Sumber>.Write}.
 *
 * <p>Hanya sumber yang benar-benar punya endpoint di /api/external/v1. Sumber
 * yang baru bisa dibaca hanya punya {@code OR.X} dan {@code OR.X.Read}. Setiap
 * endpoint menuntut satu scope .Read atau .Write; {@code OR.X} memenuhi
 * keduanya. Tidak ada scope yang diberikan otomatis.
 */
public final class ExternalScopes {

    /** Sumber → apakah punya akses tulis. Urutan abjad, seperti daftar UiPath. */
    public static final Map<String, Boolean> RESOURCES = orderedResources();

    public static final String ADMINISTRATION_READ = "OR.Administration.Read";
    public static final String ASSETS_READ = "OR.Assets.Read";
    public static final String ASSETS_WRITE = "OR.Assets.Write";
    public static final String AUDIT_READ = "OR.Audit.Read";
    public static final String EXECUTION_READ = "OR.Execution.Read";
    public static final String FOLDERS_READ = "OR.Folders.Read";
    public static final String JOBS_READ = "OR.Jobs.Read";
    public static final String JOBS_WRITE = "OR.Jobs.Write";
    public static final String MACHINES_READ = "OR.Machines.Read";
    public static final String MONITORING_READ = "OR.Monitoring.Read";
    public static final String QUEUES_READ = "OR.Queues.Read";
    public static final String QUEUES_WRITE = "OR.Queues.Write";
    public static final String ROBOTS_READ = "OR.Robots.Read";

    /** Semua scope yang dikenal, urutan tampil. */
    public static final List<String> ALL = allScopes();

    /**
     * Nama scope V27 (sebelum bentuk OR.*), masih diterima saat meminta token
     * supaya klien lama tidak patah.
     */
    static final Map<String, String> LEGACY = Map.of(
            "processes:read", EXECUTION_READ,
            "jobs:read", JOBS_READ,
            "jobs:create", JOBS_WRITE,
            "jobs:cancel", JOBS_WRITE,
            "folders:read", FOLDERS_READ);

    private ExternalScopes() {
    }

    private static Map<String, Boolean> orderedResources() {
        Map<String, Boolean> resources = new LinkedHashMap<>();
        resources.put("Administration", false);
        resources.put("Assets", true);
        resources.put("Audit", false);
        resources.put("Execution", false);
        resources.put("Folders", false);
        resources.put("Jobs", true);
        resources.put("Machines", false);
        resources.put("Monitoring", false);
        resources.put("Queues", true);
        resources.put("Robots", false);
        return resources;
    }

    private static List<String> allScopes() {
        List<String> scopes = new ArrayList<>();
        RESOURCES.forEach((resource, writable) -> {
            scopes.add("OR." + resource);
            scopes.add("OR." + resource + ".Read");
            if (writable) scopes.add("OR." + resource + ".Write");
        });
        return List.copyOf(scopes);
    }

    /**
     * Scope dipisah spasi seperti di OAuth ({@code "OR.Jobs OR.Folders.Read"});
     * nama V27 diterjemahkan ke bentuk OR.*.
     *
     * @throws IllegalArgumentException kalau ada scope yang tidak dikenal
     */
    public static Set<String> parse(String text) {
        Set<String> scopes = new LinkedHashSet<>();
        if (text == null || text.isBlank()) return scopes;

        for (String raw : text.trim().split("\\s+")) {
            String scope = LEGACY.getOrDefault(raw, raw);
            if (!ALL.contains(scope)) throw new IllegalArgumentException(raw);
            scopes.add(scope);
        }

        return scopes;
    }

    /** Bentuk OAuth: dipisah spasi, urutan baku. */
    public static String format(Set<String> scopes) {
        return String.join(" ", ALL.stream().filter(scopes::contains).toList());
    }

    /**
     * {@code granted} mencakup {@code wanted}: sama persis, atau {@code OR.X}
     * untuk {@code OR.X.Read} / {@code OR.X.Write}.
     */
    public static boolean covers(Set<String> granted, String wanted) {
        if (granted.contains(wanted)) return true;
        int dot = wanted.lastIndexOf('.');
        String suffix = dot < 0 ? "" : wanted.substring(dot);
        return (".Read".equals(suffix) || ".Write".equals(suffix)) && granted.contains(wanted.substring(0, dot));
    }

    /** Scope di {@code requested} yang dicakup {@code granted}. */
    public static Set<String> coveredBy(Set<String> granted, Set<String> requested) {
        Set<String> result = new LinkedHashSet<>();
        for (String scope : requested) {
            if (covers(granted, scope)) result.add(scope);
        }
        return result;
    }
}
