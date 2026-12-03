package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.request.MoveToFolderRequest;
import com.openorchestrator.dto.request.SaveAssetRequest;
import com.openorchestrator.dto.request.SaveCredentialRequest;
import com.openorchestrator.dto.response.CredentialValueResponse;
import com.openorchestrator.repository.AssetLocation;
import com.openorchestrator.repository.AssetRepository;
import com.openorchestrator.repository.FolderRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.security.PermissionChecker;
import com.openorchestrator.security.SecretBox;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.function.Executable;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.http.HttpStatus;

import java.nio.file.Path;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Kredensial sebagai aset bertipe Credential.
 *
 * <p>Penyandiannya ASLI — SecretBox dengan kunci sementara — supaya yang diuji
 * juga bahwa kata sandi benar-benar tersimpan tersandi dan bisa dibuka lagi
 * lewat jalur Get Credential. Yang palsu hanya tabelnya.
 */
class AssetServiceTest {

    private final OpenOrchestratorPrincipal principal =
            new OpenOrchestratorPrincipal(UUID.randomUUID(), UUID.randomUUID(), "OO_Admin", "Administrator");
    private final FakeFolders folders = new FakeFolders();
    private final FakeAssetRepository assets = new FakeAssetRepository();

    // Administrator membuka semua folder; pengguna lain hanya yang ditugaskan kepadanya.
    private final PermissionChecker administratorOnly = (caller, permission) -> "Administrator".equals(caller.role());

    private AssetService assetService;

    @BeforeEach
    void createService(@TempDir Path keyDirectory) throws Exception {
        assetService = new AssetService(assets, new SecretBox(keyDirectory.resolve("signing.key").toString()),
                new FolderAccessService(folders, administratorOnly), (caller, permission) -> true);
    }

    @Test
    @DisplayName("aset Credential menyimpan nama pengguna, dan kata sandinya tersandi")
    void credentialIsStoredAsAsset() {
        save("Email", "Credential", "budi", "rahasia-123");

        Map<String, Object> row = assets.row("Email");

        assertEquals("Credential", row.get("type"));
        assertEquals("budi", row.get("username"));
        assertNotEquals("rahasia-123", row.get("valueText"));
    }

    @Test
    @DisplayName("Get Credential tetap membaca nama pengguna dan kata sandi dari aset itu")
    void getCredentialReadsTheAsset() {
        save("Email", "Credential", "budi", "rahasia-123");

        CredentialValueResponse credential = assetService.getCredentialValue(principal, "Email", null);

        assertEquals("budi", credential.username());
        assertEquals("rahasia-123", credential.password());
    }

    @Test
    @DisplayName("Get Asset pada aset Credential menerima kata sandinya sebagai value, plus username")
    void getAssetReturnsPasswordAsValue() {
        save("Email", "Credential", "budi", "rahasia-123");

        Map<String, Object> value = assetService.getValue(principal, "Email", null);

        assertEquals("rahasia-123", value.get("value"));
        assertEquals("budi", value.get("username"));
    }

    @Test
    @DisplayName("menyunting tanpa mengisi ulang kata sandi TIDAK menghapusnya")
    void emptyPasswordKeepsStoredValue() {
        save("Email", "Credential", "budi", "rahasia-123");
        save("Email", "Credential", "budi.s", null);

        CredentialValueResponse credential = assetService.getCredentialValue(principal, "Email", null);

        assertEquals("budi.s", credential.username());
        assertEquals("rahasia-123", credential.password());
    }

    @Test
    @DisplayName("Secret yang disunting tanpa isi juga dipertahankan")
    void emptySecretKeepsStoredValue() {
        save("KunciApi", "Secret", null, "abc");
        save("KunciApi", "Secret", null, null);

        assertEquals("abc", assetService.getValue(principal, "KunciApi", null).get("value"));
    }

    @Test
    @DisplayName("berganti tipe dengan isi kosong mengosongkan nilainya, tidak menyeret nilai tersandi")
    void typeChangeDropsEncryptedValue() {
        save("Alamat", "Secret", null, "abc");
        save("Alamat", "Text", null, null);

        assertNull(assets.row("Alamat").get("valueText"));
        assertNull(assetService.getValue(principal, "Alamat", null).get("value"));
    }

    @Test
    @DisplayName("nama pengguna hanya disimpan untuk Credential")
    void usernameOnlyForCredential() {
        save("Folder", "Text", "tidak-dipakai", "C:\\Data");

        assertNull(assets.row("Folder").get("username"));
        assertFalse(assetService.getValue(principal, "Folder", null).containsKey("username"));
    }

    @Test
    @DisplayName("POST /api/credentials lama menghasilkan aset Credential yang sama")
    void legacyCredentialPathCreatesCredentialAsset() {
        assetService.saveCredential(principal, new SaveCredentialRequest("SAP", "admin", "p@ss", null));

        assertEquals("Credential", assets.row("SAP").get("type"));
        assertEquals("p@ss", assetService.getValue(principal, "SAP", null).get("value"));
        assertEquals(List.of("SAP"),
                assetService.findCredentials(principal, null).stream().map(credential -> credential.get("name")).toList());
    }

    @Test
    @DisplayName("jalur kredensial lama tidak boleh menimpa aset lain yang bernama sama")
    void legacyCredentialPathDoesNotOverwriteOtherAsset() {
        save("SAP", "Text", null, "https://sap.local");

        ApiException error = assertThrows(ApiException.class, () -> assetService.saveCredential(principal,
                new SaveCredentialRequest("SAP", "admin", "x", null)));

        assertEquals(HttpStatus.CONFLICT, error.status());
        assertEquals("Text", assets.row("SAP").get("type"));
        assertEquals("https://sap.local", assets.row("SAP").get("valueText"));
    }

    @Test
    @DisplayName("Get Credential untuk aset yang bukan Credential dijawab 404")
    void getCredentialOfNonCredentialIsNotFound() {
        save("SAP", "Text", null, "https://sap.local");

        ApiException error = assertThrows(ApiException.class,
                () -> assetService.getCredentialValue(principal, "SAP", null));

        assertEquals(HttpStatus.NOT_FOUND, error.status());
    }

    @Test
    @DisplayName("menghapus lewat jalur kredensial tidak mengenai aset lain")
    void deleteThroughCredentialPathLeavesOtherAssets() {
        save("SAP", "Text", null, "https://sap.local");

        assertThrows(ApiException.class, () -> assetService.deleteCredential(principal, "SAP", null));
        assertNotNull(assets.row("SAP"));
    }

    @Test
    @DisplayName("tipe aset yang tidak dikenal ditolak 400")
    void unknownTypeIsRejected() {
        ApiException error = assertThrows(ApiException.class, () -> save("Angka", "Desimal", null, "1.5"));

        assertEquals(HttpStatus.BAD_REQUEST, error.status());
        assertEquals("Tipe aset tidak dikenal: 'Desimal'.", error.getMessage());
    }

    @Test
    @DisplayName("nilai Integer dan Bool diperiksa sebelum disimpan")
    void typedValuesAreValidated() {
        assertEquals("Aset bertipe Integer harus berisi bilangan bulat.",
                assertThrows(ApiException.class, () -> save("Batas", "Integer", null, "sepuluh")).getMessage());
        assertEquals("Aset bertipe Bool harus berisi true atau false.",
                assertThrows(ApiException.class, () -> save("Aktif", "Bool", null, "ya")).getMessage());

        save("Batas", "Integer", null, " 10 ");
        save("Aktif", "Bool", null, "TRUE");
    }

    // ---------- folder ----------

    @Test
    @DisplayName("aset baru tinggal di folder tempat ia dibuat; tanpa folder, di folder bawaan")
    void newAssetLivesInItsFolder() {
        saveIn(folders.production, "Alamat", "Text", null, "https://contoh.id");
        save("Lain", "Text", null, "x");

        assertEquals(folders.production, assets.row("Alamat").get("folderId"));
        assertEquals(folders.shared, assets.row("Lain").get("folderId"));
    }

    @Test
    @DisplayName("nama yang sama di folder lain adalah aset lain, dengan nilainya sendiri")
    void sameNameInTwoFolders() {
        saveIn(folders.development, "SapLogin", "Credential", "dev", "sandi-dev");
        saveIn(folders.production, "SapLogin", "Credential", "prod", "sandi-prod");

        assertEquals("dev", credentialIn(folders.development));
        assertEquals("prod", credentialIn(folders.production));

        // Menyunting yang satu tidak menyentuh yang lain.
        saveIn(folders.production, "SapLogin", "Credential", "prod2", null);
        assertEquals("dev", credentialIn(folders.development));
        assertEquals("sandi-prod", assetService.getValue(principal, "SapLogin", folders.production.toString()).get("value"));

        assetService.delete(principal, "SapLogin", folders.development.toString());
        assertEquals("prod2", credentialIn(folders.production));
        assertStatus(HttpStatus.NOT_FOUND, () -> credentialIn(folders.development));
    }

    @Test
    @DisplayName("tanpa folder: satu-satunya yang ada; beberapa = folder bawaan; tanpa folder bawaan = 409")
    void nameOnlyRequests() {
        saveIn(folders.production, "Alamat", "Text", null, "prod");
        assertEquals("prod", valueWithoutFolder(principal));

        saveIn(folders.development, "Alamat", "Text", null, "dev");
        assertStatus(HttpStatus.CONFLICT, () -> valueWithoutFolder(principal));

        saveIn(folders.shared, "Alamat", "Text", null, "bawaan");
        assertEquals("bawaan", valueWithoutFolder(principal));
    }

    @Test
    @DisplayName("menyunting tanpa folder, seperti klien lama, memperbarui aset yang ada di tempatnya")
    void editingWithoutFolderUpdatesInPlace() {
        saveIn(folders.production, "Alamat", "Text", null, "lama");
        save("Alamat", "Text", null, "dari-studio");

        assertEquals(1, assets.rows.size());
        assertEquals("dari-studio", assets.row("Alamat").get("valueText"));
        assertEquals(folders.production, assets.row("Alamat").get("folderId"));
    }

    @Test
    @DisplayName("aset di folder yang tidak boleh dibuka: tidak terdaftar, dan nilainya tidak bisa diambil")
    void assetsOfInaccessibleFoldersAreHidden() {
        OpenOrchestratorPrincipal user = new OpenOrchestratorPrincipal(UUID.randomUUID(), principal.tenantId(), "budi", "Automation User");
        folders.assigned.put(user.userId(), Set.of(folders.development));
        saveIn(folders.production, "Alamat", "Text", null, "prod");

        assertStatus(HttpStatus.NOT_FOUND, () -> valueWithoutFolder(user));
        assertStatus(HttpStatus.FORBIDDEN, () -> assetService.getValue(user, "Alamat", folders.production.toString()));
        assertStatus(HttpStatus.FORBIDDEN, () -> assetService.delete(user, "Alamat", folders.production.toString()));
        assertTrue(assetService.findAll(user, null).isEmpty());

        saveIn(folders.development, "Alamat", "Text", null, "dev");
        assertEquals("dev", valueWithoutFolder(user));
        assertEquals(1, assetService.findAll(user, null).size());
    }

    @Test
    @DisplayName("menyimpan tanpa folder ditolak kalau folder bawaannya tidak boleh dibuka")
    void savingToInaccessibleDefaultFolderIsRejected() {
        OpenOrchestratorPrincipal user = new OpenOrchestratorPrincipal(UUID.randomUUID(), principal.tenantId(), "budi", "Automation User");
        folders.assigned.put(user.userId(), Set.of(folders.development));

        assertStatus(HttpStatus.FORBIDDEN, () -> assetService.save(user,
                new SaveAssetRequest("Baru", "Text", null, "x", null, null, null)));
        assertTrue(assets.rows.isEmpty());
    }

    @Test
    @DisplayName("executor membaca aset folder job-nya lebih dulu, dan tidak pernah folder di luar robotnya")
    void executorReadsItsJobFolder() {
        UUID robotId = UUID.randomUUID();
        folders.robotFolders.put(robotId, Set.of(folders.shared));
        OpenOrchestratorPrincipal executor = OpenOrchestratorPrincipal.executor(robotId, principal.tenantId(), "ROBOT",
                UUID.randomUUID(), folders.production);

        saveIn(folders.shared, "Alamat", "Text", null, "bawaan");
        saveIn(folders.production, "Alamat", "Text", null, "prod");
        saveIn(folders.development, "Rahasia", "Text", null, "dev");

        assertEquals("prod", valueWithoutFolder(executor));
        assertEquals("bawaan", assetService.getValue(executor, "Alamat", folders.shared.toString()).get("value"));
        assertStatus(HttpStatus.NOT_FOUND, () -> assetService.getValue(executor, "Rahasia", null));
        assertStatus(HttpStatus.NOT_FOUND, () -> assetService.getValue(executor, "Rahasia", folders.development.toString()));
    }

    @Test
    @DisplayName("Open Assistant membaca aset folder job yang sedang dikerjakannya, hanya selama job itu berjalan")
    void assistantReadsFolderOfRunningJob() {
        OpenOrchestratorPrincipal assistant = OpenOrchestratorPrincipal.assistant(UUID.randomUUID(), principal.tenantId(),
                "budi", "Automation User", UUID.randomUUID());
        folders.assigned.put(assistant.userId(), Set.of(folders.shared));
        saveIn(folders.production, "Alamat", "Text", null, "prod");

        assertStatus(HttpStatus.NOT_FOUND, () -> valueWithoutFolder(assistant));

        folders.assistantJobFolders = Set.of(folders.production);
        assertEquals("prod", valueWithoutFolder(assistant));
        assertEquals("prod", assetService.getValue(assistant, "Alamat", folders.production.toString()).get("value"));
    }

    @Test
    @DisplayName("Get Credential melewati aset bukan Credential yang bernama sama di folder lain")
    void getCredentialSkipsOtherTypes() {
        saveIn(folders.shared, "SAP", "Text", null, "https://sap.local");
        saveIn(folders.production, "SAP", "Credential", "admin", "p@ss");

        assertEquals("admin", assetService.getCredentialValue(principal, "SAP", null).username());
    }

    @Test
    @DisplayName("memindahkan aset: folder tujuan yang sudah punya nama itu ditolak 409")
    void moveToFolder() {
        saveIn(folders.development, "Alamat", "Text", null, "dev");
        saveIn(folders.production, "Alamat", "Text", null, "prod");

        assertStatus(HttpStatus.CONFLICT, () -> move("Alamat", folders.development, folders.production));

        move("Alamat", folders.development, folders.shared);
        assertEquals("dev", assetService.getValue(principal, "Alamat", folders.shared.toString()).get("value"));
        assertEquals("prod", assetService.getValue(principal, "Alamat", folders.production.toString()).get("value"));
    }

    // ---------- alat ----------

    private void save(String name, String type, String username, String value) {
        saveIn(null, name, type, username, value);
    }

    private void saveIn(UUID folder, String name, String type, String username, String value) {
        assetService.save(principal, new SaveAssetRequest(name, type, username, value, null, null,
                folder == null ? null : folder.toString()));
    }

    private void move(String name, UUID source, UUID target) {
        assetService.moveToFolder(principal, name, source.toString(), new MoveToFolderRequest(target.toString()));
    }

    private String credentialIn(UUID folder) {
        return assetService.getCredentialValue(principal, "SapLogin", folder.toString()).username();
    }

    private Object valueWithoutFolder(OpenOrchestratorPrincipal caller) {
        return assetService.getValue(caller, "Alamat", null).get("value");
    }

    private static void assertStatus(HttpStatus status, Executable action) {
        assertEquals(status, assertThrows(ApiException.class, action).status());
    }

    /** Tiga folder bersama, dan siapa yang ditugaskan ke sana. */
    private static final class FakeFolders extends FolderRepository {

        final UUID shared = UUID.randomUUID();
        final UUID development = UUID.randomUUID();
        final UUID production = UUID.randomUUID();
        final Map<UUID, Set<UUID>> assigned = new HashMap<>();
        final Map<UUID, Set<UUID>> robotFolders = new HashMap<>();
        Set<UUID> assistantJobFolders = Set.of();

        FakeFolders() {
            super(null);
        }

        @Override
        public List<Map<String, Object>> findAllShared(UUID tenantId) {
            return List.of(folder(shared), folder(development), folder(production));
        }

        @Override
        public Optional<Map<String, Object>> findById(UUID tenantId, UUID folderId) {
            return List.of(shared, development, production).contains(folderId)
                    ? Optional.of(folder(folderId)) : Optional.empty();
        }

        @Override
        public Optional<Map<String, Object>> findPersonal(UUID tenantId, UUID userId) {
            return Optional.empty();
        }

        @Override
        public UUID findDefaultFolderId(UUID tenantId) {
            return shared;
        }

        @Override
        public Set<UUID> findAssignedFolderIds(UUID tenantId, UUID userId) {
            return assigned.getOrDefault(userId, Set.of());
        }

        @Override
        public Set<UUID> findRobotFolderIds(UUID tenantId, UUID robotId) {
            return robotFolders.getOrDefault(robotId, Set.of());
        }

        @Override
        public Set<UUID> findAssistantJobFolderIds(UUID tenantId, UUID assistantSessionId) {
            return assistantJobFolders;
        }

        private static Map<String, Object> folder(UUID folderId) {
            return Map.of("id", folderId.toString());
        }
    }

    /** Tabel assets di memori, meniru kueri AssetRepository satu per satu. */
    private final class FakeAssetRepository extends AssetRepository {

        final Map<UUID, Map<String, Object>> rows = new LinkedHashMap<>();

        FakeAssetRepository() {
            super(null);
        }

        /** Satu-satunya aset bernama itu, atau null. */
        Map<String, Object> row(String name) {
            return rows.values().stream().filter(row -> name.equals(row.get("name"))).findFirst().orElse(null);
        }

        @Override
        public List<Map<String, Object>> findAll(UUID tenantId, Collection<UUID> folderIds) {
            return rows.values().stream().filter(row -> folderIds.contains((UUID) row.get("folderId"))).toList();
        }

        @Override
        public List<AssetLocation> findLocations(UUID tenantId, String name, Collection<UUID> folderIds) {
            return rows.entrySet().stream()
                    .filter(entry -> name.equals(entry.getValue().get("name")))
                    .map(entry -> new AssetLocation(entry.getKey(), (UUID) entry.getValue().get("folderId"),
                            folders.shared.equals(entry.getValue().get("folderId")), (String) entry.getValue().get("type")))
                    .filter(location -> folderIds.contains(location.folderId()))
                    .toList();
        }

        @Override
        public Optional<Map<String, Object>> findValue(UUID tenantId, UUID assetId) {
            return Optional.ofNullable(rows.get(assetId)).map(HashMap::new);
        }

        @Override
        public void insert(UUID tenantId, String name, String type, String username, String value,
                           String description, String scope, UUID folderId) {
            Map<String, Object> row = new HashMap<>();
            row.put("name", name);
            row.put("type", type);
            row.put("username", username);
            row.put("valueText", value);
            row.put("description", description);
            row.put("folderId", folderId);
            rows.put(UUID.randomUUID(), row);
        }

        @Override
        public void update(UUID tenantId, UUID assetId, String type, String username, String value,
                           boolean keepStoredValue, String description, String scope) {
            Map<String, Object> row = rows.get(assetId);
            row.put("type", type);
            row.put("username", username);
            if (!keepStoredValue) row.put("valueText", value);
            row.put("description", description);
        }

        @Override
        public int moveToFolder(UUID tenantId, UUID assetId, UUID folderId) {
            rows.get(assetId).put("folderId", folderId);
            return 1;
        }

        @Override
        public int delete(UUID tenantId, UUID assetId) {
            return rows.remove(assetId) == null ? 0 : 1;
        }

        @Override
        public List<Map<String, Object>> findCredentials(UUID tenantId, Collection<UUID> folderIds) {
            return findAll(tenantId, folderIds).stream().filter(row -> "Credential".equals(row.get("type"))).toList();
        }
    }
}
