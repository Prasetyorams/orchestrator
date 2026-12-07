package com.openorchestrator.security;

import com.openorchestrator.config.OpenOrchestratorProperties;
import com.openorchestrator.model.RoleNames;
import com.openorchestrator.model.UserAccess;
import com.openorchestrator.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Izin peran seseorang: apa yang boleh dilakukannya SAAT INI.
 *
 * <p>Izin dibaca dari peran orang itu saat ini di basis data, bukan dari peran
 * yang tertulis di tokennya: token berlaku berjam-jam, dan peran yang dicabut
 * harus berhenti berlaku sekarang, bukan besok pagi. Supaya denyut robot tiap
 * beberapa detik tidak menjadi kueri tiap beberapa detik, hasilnya diingat
 * selama {@code openorchestrator.permission-cache.ttl} per orang, dan dilupakan
 * seketika begitu peran atau pengguna diubah lewat OpenOrchestrator.
 *
 * <p>Peran Administrator selalu berarti semuanya, apa pun isi barisnya (lihat
 * {@link RoleNames#ADMINISTRATOR}).
 */
@Service
@RequiredArgsConstructor
public class PermissionService implements PermissionChecker {

    /** @param mustChangePassword V34: hanya profil, ganti sandi, dan keluar yang boleh (PermissionInterceptor) */
    private record CachedAccess(Set<String> patterns, boolean mustChangePassword, Instant expiresAt) {
    }

    /**
     * Yang boleh dilakukan Executor lewat token job-nya: yang dipanggil activity
     * kategori Orchestrator — aset dan kredensial, antrean, ember, Start Job,
     * catatan. Tidak lebih: token itu hidup di mesin robot, di tangan workflow
     * yang ditulis siapa saja.
     */
    static final Set<String> EXECUTOR_PATTERNS = Set.of(
            "assets.read", "queues.read", "queues.update", "buckets.read", "buckets.update",
            "jobs.read", "jobs.create", "processes.read", "logs.create");

    /**
     * Paling banyak yang boleh dilakukan Open Assistant yang masuk lewat dasbor:
     * pekerjaan robot attended — denyut, mengambil dan melaporkan job, catatan,
     * jadwal, paket, dan yang dipanggil activity job-nya. Dipotong lagi oleh
     * peran pemiliknya: Open Assistant seorang Auditor tidak mendapat
     * robots.update hanya karena masuk lewat sini.
     *
     * <p>packages.create: Studio di PC yang sama memakai sesi ini untuk
     * Terbitkan (issue #19). Menghapus paket tetap lewat dasbor.
     *
     * <p>Token itu tersimpan di PC; Administrator yang menyambungkan Open
     * Assistant tidak boleh meninggalkan token pengelola penyewa di sana.
     */
    static final List<String> ASSISTANT_PERMISSIONS = List.of(
            "robots.read", "robots.update", "jobs.read", "jobs.create", "jobs.update",
            "processes.read", "packages.read", "packages.create", "triggers.read", "logs.create",
            "assets.read", "queues.read", "queues.update", "buckets.read", "buckets.update");

    private final UserRepository userRepository;
    private final OpenOrchestratorProperties properties;
    private final Clock clock;

    private final Map<UUID, CachedAccess> cache = new ConcurrentHashMap<>();

    /** Pola izin peran orang itu saat ini; kosong untuk pengguna nonaktif atau yang sudah dihapus. */
    public Set<String> patternsOf(OpenOrchestratorPrincipal principal) {
        // Agent tidak memegang izin peran sama sekali — yang boleh ia panggil
        // ditentukan PermissionInterceptor (Access.AGENT), bukan izin.
        if (principal.isAgent()) return Set.of();
        if (principal.isExecutor()) return EXECUTOR_PATTERNS;
        if (principal.isAssistant()) return assistantPermissions(rolePatterns(principal));

        return rolePatterns(principal);
    }

    /** Izin peran yang juga ada di {@link #ASSISTANT_PERMISSIONS}, satu per satu (tanpa pola). */
    static Set<String> assistantPermissions(Set<String> rolePatterns) {
        Set<String> allowed = new LinkedHashSet<>();

        for (String permission : ASSISTANT_PERMISSIONS) {
            if (PermissionCatalog.matches(rolePatterns, permission)) allowed.add(permission);
        }

        return allowed;
    }

    private Set<String> rolePatterns(OpenOrchestratorPrincipal principal) {
        return access(principal).patterns();
    }

    /**
     * V34: orang ini wajib mengganti sandinya dulu. Hanya pengguna — agent,
     * executor, dan aplikasi eksternal bukan pemilik sandi.
     */
    @Override
    public boolean mustChangePassword(OpenOrchestratorPrincipal principal) {
        return principal.kind() == OpenOrchestratorPrincipal.Kind.USER && access(principal).mustChangePassword();
    }

    private CachedAccess access(OpenOrchestratorPrincipal principal) {
        Instant now = clock.instant();
        CachedAccess cached = cache.get(principal.userId());

        if (cached != null && cached.expiresAt().isAfter(now)) return cached;

        CachedAccess loaded = loadAccess(principal, now.plus(properties.permissionCache().ttl()));
        cache.put(principal.userId(), loaded);

        return loaded;
    }

    @Override
    public boolean isAllowed(OpenOrchestratorPrincipal principal, String permission) {
        return PermissionCatalog.matches(patternsOf(principal), permission);
    }

    @Override
    public boolean isAllowedForAccount(OpenOrchestratorPrincipal principal, String permission) {
        return principal.isAssistant()
                ? PermissionCatalog.matches(rolePatterns(principal), permission)
                : isAllowed(principal, permission);
    }

    /** Sesudah peran atau pengguna berubah: yang tersimpan tidak boleh berlaku lebih lama lagi. */
    public void invalidateCache() {
        cache.clear();
    }

    private CachedAccess loadAccess(OpenOrchestratorPrincipal principal, Instant expiresAt) {
        // Pengguna yang dinonaktifkan tidak kehilangan tokennya — token tidak
        // bisa ditarik kembali — tapi kehilangan semua izinnya sekarang juga.
        return userRepository.findAccess(principal.userId(), principal.tenantId())
                .filter(UserAccess::active)
                .map(a -> new CachedAccess(patternsOfRole(a), a.mustChangePassword(), expiresAt))
                .orElse(new CachedAccess(Set.of(), false, expiresAt));
    }

    /** Gabungan izin semua perannya (V35); Administrator di antaranya berarti semuanya. */
    private static Set<String> patternsOfRole(UserAccess access) {
        return access.isAdministrator()
                ? Set.of(Permissions.ALL)
                : PermissionCatalog.parsePatterns(access.permissions());
    }
}
