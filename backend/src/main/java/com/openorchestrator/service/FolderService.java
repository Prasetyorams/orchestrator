package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.common.Uuids;
import com.openorchestrator.dto.request.AssignRobotRequest;
import com.openorchestrator.dto.request.AssignUserRequest;
import com.openorchestrator.dto.request.FolderRequest;
import com.openorchestrator.dto.response.CreatedResponse;
import com.openorchestrator.dto.response.FolderMembersResponse;
import com.openorchestrator.dto.response.FolderTreeResponse;
import com.openorchestrator.model.FolderAccess;
import com.openorchestrator.repository.FolderRepository;
import com.openorchestrator.repository.RobotRepository;
import com.openorchestrator.repository.UserRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.security.PermissionChecker;
import com.openorchestrator.security.Permissions;
import lombok.RequiredArgsConstructor;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static com.openorchestrator.service.FolderAccessService.FOLDER_NOT_FOUND;
import static com.openorchestrator.service.FolderAccessService.OWNER_ID_COLUMN;

/**
 * Aturan tentang folder: bentuk pohonnya, dan siapa ditugaskan ke mana.
 *
 * <p>Membuat, mengubah, dan menghapus folder masing-masing butuh
 * folders.create, folders.update, dan folders.delete. Siapa boleh MEMBUKA
 * folder mana ada di {@link FolderAccessService}.
 */
@Service
@RequiredArgsConstructor
public class FolderService {

    /** Batas panjang, mengikuti kolomnya di V4. */
    static final int MAX_NAME_LENGTH = 120;
    static final int MAX_DESCRIPTION_LENGTH = 400;

    private static final String ID_COLUMN = "id";
    private static final String PARENT_ID_COLUMN = "parentId";
    private static final String NAME_COLUMN = "name";
    private static final String IS_DEFAULT_COLUMN = "isDefault";
    private static final String ACCESSIBLE_FLAG = "accessible";

    private final FolderRepository folderRepository;
    private final FolderAccessService folderAccessService;
    private final PermissionChecker permissionChecker;
    private final UserRepository userRepository;
    private final RobotRepository robotRepository;

    // -----------------------------------------------------------------
    // Pohon
    // -----------------------------------------------------------------

    /**
     * Isi bilah folder: folder bersama yang boleh dilihat, dan Folder Saya.
     *
     * <p>Folder yang tidak boleh dibuka tidak dikirim sama sekali, termasuk
     * leluhur folder yang boleh dibuka: namanya pun bukan urusan orang itu.
     * Yang ditugaskan hanya ke "Keuangan / Tagihan" melihat "Tagihan" di akar.
     */
    public FolderTreeResponse getTree(OpenOrchestratorPrincipal principal) {
        if (principal.isExecutor()) return getJobTree(principal);

        List<Map<String, Object>> sharedFolders = folderRepository.findAllShared(principal.tenantId());
        FolderAccess access = folderAccessService.accessibleFolders(principal);

        List<Map<String, Object>> visibleFolders = onlyAccessible(sharedFolders, access);

        // Dibaca klien lama, yang dulu juga menerima folder yang tidak bisa dibuka.
        for (Map<String, Object> folder : visibleFolders) folder.put(ACCESSIBLE_FLAG, true);

        return new FolderTreeResponse(
                visibleFolders,
                folderRepository.findPersonal(principal.tenantId(), principal.userId()).orElse(null),
                permissionChecker.isAllowed(principal, Permissions.FOLDERS_CREATE));
    }

    /**
     * Folder yang boleh dipakai activity sebuah job: folder robotnya dan folder job itu sendiri.
     *
     * <p>Robot mencocokkan jalur yang ditulis perancang workflow ("Keuangan/Tagihan").
     * Karena itu leluhur yang tidak boleh dibuka tetap dikirim di sini — namanya
     * saja, dengan {@code accessible=false} — supaya jalurnya tidak terpotong.
     */
    private FolderTreeResponse getJobTree(OpenOrchestratorPrincipal executor) {
        FolderAccess access = folderAccessService.accessibleFolders(executor);

        Map<String, Map<String, Object>> foldersById = new LinkedHashMap<>();
        for (Map<String, Object> folder : folderRepository.findAllShared(executor.tenantId())) {
            foldersById.put(idOf(folder), folder);
        }

        Set<String> neededIds = new HashSet<>();
        for (Map<String, Object> folder : foldersById.values()) {
            if (!access.allows(Uuids.parseOrNull(idOf(folder)))) continue;

            // Berhenti di folder yang sudah tercatat: leluhurnya juga sudah.
            Map<String, Object> current = folder;
            while (current != null && neededIds.add(idOf(current))) {
                current = foldersById.get((String) current.get(PARENT_ID_COLUMN));
            }
        }

        List<Map<String, Object>> folders = new ArrayList<>();
        for (Map<String, Object> folder : foldersById.values()) {
            if (!neededIds.contains(idOf(folder))) continue;

            boolean accessible = access.allows(Uuids.parseOrNull(idOf(folder)));
            Map<String, Object> row = accessible ? folder : new LinkedHashMap<>();
            if (!accessible) {
                for (String column : List.of(ID_COLUMN, PARENT_ID_COLUMN, NAME_COLUMN)) row.put(column, folder.get(column));
            }
            row.put(ACCESSIBLE_FLAG, accessible);
            folders.add(row);
        }

        return new FolderTreeResponse(folders, findPersonalJobFolder(executor), false);
    }

    /** Folder Saya tempat job ini berjalan, atau null kalau job-nya di folder bersama. */
    private Map<String, Object> findPersonalJobFolder(OpenOrchestratorPrincipal executor) {
        if (executor.folderId() == null) return null;

        Map<String, Object> folder = folderRepository.findById(executor.tenantId(), executor.folderId()).orElse(null);
        if (folder == null || folder.get(OWNER_ID_COLUMN) == null) return null;

        folder.remove(OWNER_ID_COLUMN);
        return folder;
    }

    /** Halaman pengelolaan; bagi pengelola folder termasuk folder pribadi setiap orang. */
    public List<Map<String, Object>> findAllForManagement(OpenOrchestratorPrincipal principal) {
        permissionChecker.require(principal, Permissions.FOLDERS_READ);

        return onlyAccessible(folderRepository.findAllForManagement(principal.tenantId()),
                folderAccessService.accessibleFolders(principal));
    }

    /**
     * Buang folder yang tidak boleh dibuka; anak yang tersisa menempel pada
     * leluhur terdekat yang masih terlihat, atau pindah ke akar.
     */
    private static List<Map<String, Object>> onlyAccessible(List<Map<String, Object>> folders, FolderAccess access) {
        if (access.allFolders()) return folders;

        Map<String, Map<String, Object>> foldersById = new HashMap<>();
        for (Map<String, Object> folder : folders) foldersById.put(idOf(folder), folder);

        Map<String, String> visibleParents = new HashMap<>();
        List<Map<String, Object>> visibleFolders = new ArrayList<>();

        for (Map<String, Object> folder : folders) {
            if (!access.allows(Uuids.parseOrNull(idOf(folder)))) continue;

            Map<String, Object> parent = foldersById.get((String) folder.get(PARENT_ID_COLUMN));

            // Dibatasi: data rusak (dua folder saling menjadi induk) tidak boleh memutar selamanya.
            for (int depth = 0; parent != null && !access.allows(Uuids.parseOrNull(idOf(parent))); depth++) {
                parent = depth < folders.size() ? foldersById.get((String) parent.get(PARENT_ID_COLUMN)) : null;
            }

            visibleParents.put(idOf(folder), parent == null ? null : idOf(parent));
            visibleFolders.add(folder);
        }

        // Sesudah semuanya dihitung: induk yang diganti lebih awal akan memutus jalan ke leluhurnya.
        for (Map<String, Object> folder : visibleFolders) {
            folder.put(PARENT_ID_COLUMN, visibleParents.get(idOf(folder)));
        }

        return visibleFolders;
    }

    /**
     * Folder Saya milik orang yang meminta, dibuat kalau belum ada.
     *
     * <p>Dibuat saat pertama kali DIBUKA, bukan saat penggunanya dibuat:
     * kebanyakan orang tidak pernah memakainya, dan seratus folder kosong
     * hanya memenuhi halaman pengelolaan.
     */
    @Transactional
    public Map<String, Object> getOrCreatePersonalFolder(OpenOrchestratorPrincipal principal) {
        return folderRepository.findPersonal(principal.tenantId(), principal.userId()).orElseGet(() -> {
            folderRepository.insertPersonal(principal.tenantId(), principal.userId());

            return folderRepository.findPersonal(principal.tenantId(), principal.userId())
                    .orElseThrow(() -> new IllegalStateException("Folder Saya tidak tersimpan."));
        });
    }

    // -----------------------------------------------------------------
    // Membuat, mengubah, menghapus
    // -----------------------------------------------------------------

    @Transactional
    public CreatedResponse create(OpenOrchestratorPrincipal principal, FolderRequest request) {
        permissionChecker.require(principal, Permissions.FOLDERS_CREATE);

        String name = validateName(request.name());
        UUID parentId = resolveParent(principal.tenantId(), request.parentId());

        if (folderRepository.isNameTaken(principal.tenantId(), parentId, name, null)) {
            throw nameTaken(name);
        }

        UUID folderId = UUID.randomUUID();

        try {
            folderRepository.insert(folderId, principal.tenantId(), parentId, name,
                    normalizeDescription(request.description()));
        } catch (DuplicateKeyException e) {
            // Orang lain membuat nama yang sama di antara pemeriksaan dan
            // penyimpanan. Jawabannya sama dengan pemeriksaan di atas.
            throw nameTaken(name);
        }

        if (parentId != null) folderRepository.copyAssignments(principal.tenantId(), parentId, folderId);

        return CreatedResponse.of(folderId);
    }

    /**
     * Ganti nama, keterangan, atau induk.
     *
     * <p>Folder bawaan boleh berganti nama tapi tetap di akar: folder itu
     * tempat jatuhnya segala yang datang tanpa folder, dan tempat seperti itu
     * tidak boleh tersembunyi di dalam cabang lain.
     */
    @Transactional
    public void update(OpenOrchestratorPrincipal principal, String folderIdText, FolderRequest request) {
        permissionChecker.require(principal, Permissions.FOLDERS_UPDATE);

        UUID folderId = parseFolderId(folderIdText);
        Map<String, Object> folder = findFolder(principal.tenantId(), folderId);

        if (folder.get(OWNER_ID_COLUMN) != null) {
            throw ApiException.badRequest("Folder Saya tidak bisa diganti nama atau dipindah.");
        }

        // Keterangan kosong berarti dihapus: dialog sunting selalu mengirimnya,
        // dan mengosongkan isiannya memang dimaksudkan untuk membuangnya.
        String name = request.name() == null ? (String) folder.get(NAME_COLUMN) : validateName(request.name());
        String description = normalizeDescription(request.description());

        UUID parentId = Uuids.parseOrNull((String) folder.get(PARENT_ID_COLUMN));

        if (request.parentIdProvided()) {
            UUID newParentId = resolveParent(principal.tenantId(), request.parentId());

            if (Boolean.TRUE.equals(folder.get(IS_DEFAULT_COLUMN)) && newParentId != null) {
                throw ApiException.badRequest("Folder bawaan harus tetap di akar.");
            }

            if (newParentId != null && (newParentId.equals(folderId)
                    || folderRepository.findDescendantIds(principal.tenantId(), folderId).contains(newParentId))) {
                throw ApiException.badRequest("Folder tidak bisa dipindah ke dalam dirinya sendiri.");
            }

            parentId = newParentId;
        }

        if (folderRepository.isNameTaken(principal.tenantId(), parentId, name, folderId)) {
            throw nameTaken(name);
        }

        try {
            folderRepository.update(principal.tenantId(), folderId, name, description, parentId);
        } catch (DuplicateKeyException e) {
            throw nameTaken(name);
        }
    }

    /**
     * Hapus folder yang sudah KOSONG.
     *
     * <p>Folder yang masih berisi ditolak, bukan dikosongkan diam-diam:
     * menghapus satu folder tidak boleh sekaligus menghapus proses, aset, dan
     * antrean yang mungkin masih dipakai robot di tempat lain.
     *
     * <p>Riwayat pekerjaannya tidak menghalangi. Riwayat itu dipindah ke
     * induknya — atau ke folder bawaan untuk folder di akar — supaya tetap
     * bisa dibaca.
     */
    @Transactional
    public void delete(OpenOrchestratorPrincipal principal, String folderIdText) {
        permissionChecker.require(principal, Permissions.FOLDERS_DELETE);

        UUID folderId = parseFolderId(folderIdText);
        Map<String, Object> folder = findFolder(principal.tenantId(), folderId);

        if (Boolean.TRUE.equals(folder.get(IS_DEFAULT_COLUMN))) {
            throw ApiException.badRequest("Folder bawaan tidak bisa dihapus.");
        }

        if (folderRepository.hasChildren(principal.tenantId(), folderId)) {
            throw ApiException.badRequest("Folder '" + folder.get(NAME_COLUMN)
                    + "' masih punya subfolder. Pindahkan atau hapus subfoldernya dulu.");
        }

        if (folderRepository.countContents(principal.tenantId(), folderId) > 0) {
            throw ApiException.badRequest("Folder '" + folder.get(NAME_COLUMN)
                    + "' masih berisi proses, pemicu, antrean, aset, atau ember penyimpanan. Pindahkan atau hapus isinya dulu.");
        }

        UUID parentId = Uuids.parseOrNull((String) folder.get(PARENT_ID_COLUMN));
        folderRepository.moveJobs(principal.tenantId(), folderId,
                parentId != null ? parentId : folderRepository.findDefaultFolderId(principal.tenantId()));

        folderRepository.delete(principal.tenantId(), folderId);
    }

    // -----------------------------------------------------------------
    // Penugasan
    // -----------------------------------------------------------------

    /** Pengguna dan robot yang ditugaskan; boleh dilihat siapa pun yang boleh membuka foldernya. */
    public FolderMembersResponse getMembers(OpenOrchestratorPrincipal principal, String folderIdText) {
        UUID folderId = parseFolderId(folderIdText);
        Map<String, Object> folder = folderAccessService.requireAccessibleFolder(principal, folderId);

        boolean canManageUsers = folderAccessService.canManageFolders(principal) && folder.get(OWNER_ID_COLUMN) == null;
        boolean canManageRobots = canManageRobots(principal, folder);

        // Id pemilik tidak ikut keluar; yang perlu diketahui layar sudah ada di "personal".
        folder.remove(OWNER_ID_COLUMN);

        return new FolderMembersResponse(
                folder,
                folderRepository.findAssignedUsers(principal.tenantId(), folderId),
                folderRepository.findAssignedRobots(principal.tenantId(), folderId),
                canManageUsers,
                canManageRobots,
                // Sama dengan robot: pengelola folder, atau pemilik Folder Saya (FolderMachineService).
                canManageRobots);
    }

    @Transactional
    public void assignUser(OpenOrchestratorPrincipal principal, String folderIdText, AssignUserRequest request) {
        permissionChecker.require(principal, Permissions.FOLDERS_UPDATE);

        UUID folderId = requireSharedFolder(principal, folderIdText);
        UUID userId = userRepository.findIdByUsername(principal.tenantId(), request.username())
                .orElseThrow(() -> ApiException.notFound("Pengguna tidak ada."));

        folderRepository.assignUser(principal.tenantId(), folderId, userId);
    }

    @Transactional
    public void unassignUser(OpenOrchestratorPrincipal principal, String folderIdText, String username) {
        permissionChecker.require(principal, Permissions.FOLDERS_UPDATE);

        UUID folderId = requireSharedFolder(principal, folderIdText);
        UUID userId = userRepository.findIdByUsername(principal.tenantId(), username).orElse(null);

        if (userId == null || folderRepository.unassignUser(principal.tenantId(), folderId, userId) == 0) {
            throw ApiException.notFound("Pengguna itu tidak ditugaskan ke folder ini.");
        }
    }

    @Transactional
    public void assignRobot(OpenOrchestratorPrincipal principal, String folderIdText, AssignRobotRequest request) {
        UUID folderId = requireRobotManagement(principal, folderIdText);
        UUID robotId = robotRepository.findIdByName(principal.tenantId(), request.robotName())
                .orElseThrow(() -> ApiException.notFound("Robot '" + request.robotName() + "' tidak ada."));

        folderRepository.assignRobot(principal.tenantId(), folderId, robotId);
    }

    @Transactional
    public void unassignRobot(OpenOrchestratorPrincipal principal, String folderIdText, String robotName) {
        UUID folderId = requireRobotManagement(principal, folderIdText);
        UUID robotId = robotRepository.findIdByName(principal.tenantId(), robotName).orElse(null);

        if (robotId == null || folderRepository.unassignRobot(principal.tenantId(), folderId, robotId) == 0) {
            throw ApiException.notFound("Robot itu tidak ditugaskan ke folder ini.");
        }
    }

    /**
     * Robot folder bersama diatur pengelola folder. Robot Folder Saya diatur
     * pemiliknya: itu tempat kerja pribadinya, dan menunggu Administrator
     * hanya untuk menjalankan prosesnya sendiri tidak masuk akal.
     */
    private boolean canManageRobots(OpenOrchestratorPrincipal principal, Map<String, Object> folder) {
        Object ownerId = folder.get(OWNER_ID_COLUMN);

        if (ownerId != null) {
            return principal.userId().toString().equals(ownerId) || folderAccessService.canManageFolders(principal);
        }

        return folderAccessService.canManageFolders(principal);
    }

    private UUID requireRobotManagement(OpenOrchestratorPrincipal principal, String folderIdText) {
        UUID folderId = parseFolderId(folderIdText);
        Map<String, Object> folder = folderAccessService.requireAccessibleFolder(principal, folderId);

        if (!canManageRobots(principal, folder)) throw PermissionChecker.denied(Permissions.FOLDERS_UPDATE);

        return folderId;
    }

    // -----------------------------------------------------------------
    // Alat
    // -----------------------------------------------------------------

    private Map<String, Object> findFolder(UUID tenantId, UUID folderId) {
        return folderRepository.findById(tenantId, folderId).orElseThrow(() -> ApiException.notFound(FOLDER_NOT_FOUND));
    }

    private UUID requireSharedFolder(OpenOrchestratorPrincipal principal, String folderIdText) {
        UUID folderId = parseFolderId(folderIdText);
        Map<String, Object> folder = findFolder(principal.tenantId(), folderId);

        if (folder.get(OWNER_ID_COLUMN) != null) {
            throw ApiException.badRequest(
                    "Folder Saya hanya milik pemiliknya; pengguna lain tidak bisa ditugaskan ke sana.");
        }

        return folderId;
    }

    /** Induk yang diminta: harus ada, dan bukan folder pribadi. */
    private UUID resolveParent(UUID tenantId, String parentIdText) {
        if (parentIdText == null) return null;

        UUID parentId = Uuids.parseOrNull(parentIdText);
        Map<String, Object> parent = parentId == null
                ? null
                : folderRepository.findById(tenantId, parentId).orElse(null);

        if (parent == null) throw ApiException.notFound("Folder induk tidak ada.");

        if (parent.get(OWNER_ID_COLUMN) != null) {
            throw ApiException.badRequest("Folder Saya tidak bisa punya subfolder.");
        }

        return parentId;
    }

    /**
     * Nama folder: wajib, tidak terlalu panjang, dan tanpa garis miring.
     *
     * <p>Garis miring dipakai untuk menuliskan jalurnya — "Keuangan / Tagihan"
     * — dan nama yang memuatnya membuat jalur itu terbaca sebagai folder lain.
     */
    private static String validateName(String name) {
        if (name == null || name.isBlank()) throw ApiException.badRequest("Nama folder wajib diisi.");

        String trimmed = name.trim();

        if (trimmed.length() > MAX_NAME_LENGTH) {
            throw ApiException.badRequest("Nama folder paling panjang " + MAX_NAME_LENGTH + " karakter.");
        }

        if (trimmed.contains("/") || trimmed.contains("\\")) {
            throw ApiException.badRequest("Nama folder tidak boleh memuat garis miring.");
        }

        return trimmed;
    }

    private static String normalizeDescription(String description) {
        if (description == null) return null;

        String trimmed = description.trim();
        if (trimmed.isEmpty()) return null;

        if (trimmed.length() > MAX_DESCRIPTION_LENGTH) {
            throw ApiException.badRequest("Keterangan paling panjang " + MAX_DESCRIPTION_LENGTH + " karakter.");
        }

        return trimmed;
    }

    private static ApiException nameTaken(String name) {
        return ApiException.conflict("Folder '" + name + "' sudah ada di tempat itu.");
    }

    private static UUID parseFolderId(String folderIdText) {
        UUID folderId = Uuids.parseOrNull(folderIdText);
        if (folderId == null) throw ApiException.notFound(FOLDER_NOT_FOUND);
        return folderId;
    }

    private static String idOf(Map<String, Object> folder) {
        return (String) folder.get(ID_COLUMN);
    }
}
