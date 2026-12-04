package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.common.Uuids;
import com.openorchestrator.model.FolderAccess;
import com.openorchestrator.repository.FolderRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.security.PermissionChecker;
import com.openorchestrator.security.Permissions;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Siapa boleh membuka folder mana.
 *
 * <p>HAK di sini sederhana, dan sengaja begitu:
 *
 * <ul>
 *   <li>Peran yang boleh MENUGASKAN orang ke folder (folders.update) melihat
 *       semua folder bersama: ia toh bisa menugaskan dirinya sendiri ke mana
 *       pun, jadi menyembunyikan folder darinya tidak melindungi apa-apa.
 *       Administrator termasuk di sini.</li>
 *   <li>Pengguna lain hanya melihat folder tempat ia ditugaskan, ditambah
 *       Folder Saya miliknya sendiri.</li>
 *   <li>Folder Saya hanya terlihat oleh pemiliknya di bilah folder.
 *       Pengelola folder tetap bisa membukanya dari halaman pengelolaan,
 *       karena harus ada yang bisa membereskannya kalau pemiliknya sudah
 *       pergi.</li>
 * </ul>
 *
 * <p>Haknya milik AKUN, bukan tokennya: folder yang terlihat di Studio dan
 * Open Assistant sama dengan yang terlihat di dasbor.
 *
 * <p>ASET hanya bisa dibaca dan diubah di folder yang boleh dibuka, disebut
 * foldernya atau tidak ({@link #resolveAssetFolders}). Untuk proses, antrean,
 * dan ember, permintaan tanpa folder dari Studio dan Open Assistant masih
 * menjangkau seluruh penyewa seperti sebelum folder ada.
 *
 * <p>Dipisah dari {@link FolderService}: hampir setiap layanan memerlukan
 * aturan ini, sedangkan pengelolaan pohon folder hanya diperlukan satu.
 */
@Service
@RequiredArgsConstructor
public class FolderAccessService {

    static final String FOLDER_NOT_FOUND = "Folder tidak ada.";
    static final String OWNER_ID_COLUMN = "ownerId";

    private final FolderRepository folderRepository;
    private final PermissionChecker permissionChecker;

    /** Melihat dan mengatur semua folder bersama — lihat keterangan kelas. */
    public boolean canManageFolders(OpenOrchestratorPrincipal principal) {
        return permissionChecker.isAllowed(principal, Permissions.FOLDERS_UPDATE);
    }

    /** Folder yang boleh dibuka seseorang. */
    public FolderAccess accessibleFolders(OpenOrchestratorPrincipal principal) {
        if (principal.isExecutor()) return FolderAccess.only(executorFolders(principal));
        if (seesAllFolders(principal)) return FolderAccess.all();

        return FolderAccess.only(withPersonalFolder(principal,
                folderRepository.findAssignedFolderIds(principal.tenantId(), principal.userId())));
    }

    /**
     * Folder-folder yang asetnya boleh dipakai sebuah permintaan.
     *
     * <p>Menyebut folder: folder itu saja, sesudah diperiksa haknya. Tanpa
     * folder: semua yang boleh dibuka akun atau robotnya — tidak pernah seluruh
     * penyewa, dan tidak pernah Folder Saya orang lain. Folder job yang sedang
     * dikerjakan robot itu selalu termasuk: tanpa asetnya, job-nya tidak bisa
     * jalan.
     */
    public Set<UUID> resolveAssetFolders(OpenOrchestratorPrincipal principal, String folderId) {
        Set<UUID> jobFolders = currentJobFolders(principal);
        UUID requested = Uuids.parseOrNull(folderId);

        if (requested != null && jobFolders.contains(requested)) return Set.of(requested);
        if (folderId != null && !folderId.isBlank()) return Set.of(resolveFolderFilter(principal, folderId));

        Set<UUID> folderIds = new HashSet<>(jobFolders);
        FolderAccess access = accessibleFolders(principal);

        if (!access.allFolders()) {
            folderIds.addAll(access.folderIds());
            return folderIds;
        }

        for (Map<String, Object> folder : folderRepository.findAllShared(principal.tenantId())) {
            folderIds.add(Uuids.parseOrNull((String) folder.get("id")));
        }

        return withPersonalFolder(principal, folderIds);
    }

    /** Folder job yang sedang dikerjakan robot di balik token itu; kosong untuk yang bukan robot. */
    public Set<UUID> currentJobFolders(OpenOrchestratorPrincipal principal) {
        if (principal.isExecutor()) return principal.folderId() == null ? Set.of() : Set.of(principal.folderId());
        if (principal.isAssistant()) {
            return folderRepository.findAssistantJobFolderIds(principal.tenantId(), principal.assistantSessionId());
        }

        return Set.of();
    }

    /** Folder bawaan, tempat jatuhnya yang disimpan tanpa menyebut folder — kalau boleh dibuka. */
    public UUID requireDefaultFolder(OpenOrchestratorPrincipal principal) {
        UUID folderId = folderRepository.findDefaultFolderId(principal.tenantId());
        requireAccessibleFolder(principal, folderId);

        return folderId;
    }

    private boolean seesAllFolders(OpenOrchestratorPrincipal principal) {
        return permissionChecker.isAllowedForAccount(principal, Permissions.FOLDERS_UPDATE);
    }

    private Set<UUID> withPersonalFolder(OpenOrchestratorPrincipal principal, Set<UUID> folderIds) {
        Set<UUID> all = new HashSet<>(folderIds);

        folderRepository.findPersonal(principal.tenantId(), principal.userId())
                .ifPresent(personal -> all.add(Uuids.parseOrNull((String) personal.get("id"))));

        return all;
    }

    /**
     * Folder dari parameter atau badan permintaan, sesudah diperiksa haknya.
     *
     * @return null kalau permintaannya tidak menyebut folder — artinya seluruh
     *         penyewa, seperti sebelum folder ada
     */
    public UUID resolveFolderFilter(OpenOrchestratorPrincipal principal, String folderId) {
        if (folderId == null || folderId.isBlank()) return null;

        UUID id = Uuids.parseOrNull(folderId);
        if (id == null) throw ApiException.notFound(FOLDER_NOT_FOUND);

        requireAccessibleFolder(principal, id);

        return id;
    }

    /**
     * Folder yang diminta beserta, kalau diminta, subfoldernya yang juga boleh
     * dibuka orang itu. Foldernya wajib disebut: hasilnya tidak pernah kosong.
     */
    public Set<UUID> resolveFolderScope(OpenOrchestratorPrincipal principal, String folderId,
                                        boolean includeSubfolders) {
        UUID root = resolveFolderFilter(principal, folderId);
        if (root == null) throw ApiException.badRequest("folderId wajib diisi.");

        Set<UUID> scope = new HashSet<>(Set.of(root));

        if (includeSubfolders) {
            FolderAccess access = accessibleFolders(principal);

            for (UUID descendant : folderRepository.findDescendantIds(principal.tenantId(), root)) {
                if (access.allows(descendant)) scope.add(descendant);
            }
        }

        return scope;
    }

    /**
     * Folder itu, kalau ada dan boleh dibuka — termasuk {@code ownerId}-nya.
     *
     * <p>Folder pribadi orang lain dijawab "tidak ada", bukan "tidak berhak":
     * jawaban kedua memberi tahu bahwa folder itu ada.
     */
    public Map<String, Object> requireAccessibleFolder(OpenOrchestratorPrincipal principal, UUID folderId) {
        Map<String, Object> folder = folderRepository.findById(principal.tenantId(), folderId)
                .orElseThrow(() -> ApiException.notFound(FOLDER_NOT_FOUND));

        if (principal.isExecutor()) {
            if (!executorFolders(principal).contains(folderId)) throw ApiException.notFound(FOLDER_NOT_FOUND);
            return folder;
        }

        // Aplikasi eksternal (V27): folder dan prosesnya sudah diperiksa terhadap
        // batasan aplikasinya oleh ExternalJobService sebelum sampai ke sini.
        // Folder pribadi tetap tertutup.
        if (principal.isExternalApp()) {
            if (folder.get(OWNER_ID_COLUMN) != null) throw ApiException.notFound(FOLDER_NOT_FOUND);
            return folder;
        }

        if (canManageFolders(principal)) return folder;

        Object ownerId = folder.get(OWNER_ID_COLUMN);

        if (ownerId != null) {
            if (!principal.userId().toString().equals(ownerId)) throw ApiException.notFound(FOLDER_NOT_FOUND);
            return folder;
        }

        if (seesAllFolders(principal)) return folder;

        if (!folderRepository.findAssignedFolderIds(principal.tenantId(), principal.userId()).contains(folderId)) {
            throw ApiException.forbidden("Anda tidak ditugaskan ke folder ini.");
        }

        return folder;
    }

    /**
     * Folder robot di balik sebuah token: robot job-nya (executor) atau robot
     * Open Assistant itu. Yang dihitung penugasan ROBOTNYA, bukan hak orangnya:
     * Administrator tidak perlu ditugaskan ke folder supaya robotnya bekerja di sana.
     */
    public Set<UUID> robotFolders(OpenOrchestratorPrincipal principal) {
        if (principal.isExecutor()) return executorFolders(principal);
        if (principal.isAssistant()) {
            return folderRepository.findAssistantRobotFolderIds(principal.tenantId(), principal.assistantSessionId());
        }
        return Set.of();
    }

    /**
     * Executor sebuah job melihat folder tempat robotnya ditugaskan, ditambah
     * folder job-nya sendiri — seperti robot UiPath di foldernya.
     */
    private Set<UUID> executorFolders(OpenOrchestratorPrincipal executor) {
        Set<UUID> folderIds = new HashSet<>(folderRepository.findRobotFolderIds(executor.tenantId(), executor.robotId()));
        if (executor.folderId() != null) folderIds.add(executor.folderId());
        return folderIds;
    }
}
