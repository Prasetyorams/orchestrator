package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.request.MoveToFolderRequest;
import com.openorchestrator.dto.request.SaveAssetRequest;
import com.openorchestrator.dto.request.SaveCredentialRequest;
import com.openorchestrator.dto.response.CredentialValueResponse;
import com.openorchestrator.dto.response.SaveResponse;
import com.openorchestrator.model.AssetType;
import com.openorchestrator.repository.AssetLocation;
import com.openorchestrator.repository.AssetRepository;
import com.openorchestrator.repository.FolderLocation;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.security.PermissionChecker;
import com.openorchestrator.security.Permissions;
import com.openorchestrator.security.SecretBox;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * Aturan tentang aset, termasuk kredensial.
 *
 * <p>Penyandian ada DI SINI, bukan di repository. Lapisan data yang memegang
 * kuncinya berarti setiap kueri berpotensi mengembalikan nilai polos, dan
 * satu-satunya yang mencegahnya adalah kedisiplinan penulis kuerinya.
 */
@Service
@RequiredArgsConstructor
public class AssetService {

    private static final String BOOLEAN_TRUE = "true";
    private static final String BOOLEAN_FALSE = "false";

    private final AssetRepository assetRepository;
    private final SecretBox secretBox;
    private final FolderAccessService folderAccessService;
    private final PermissionChecker permissionChecker;

    // -----------------------------------------------------------------
    // Aset
    // -----------------------------------------------------------------

    /** Tanpa {@code folderId}: aset di semua folder yang boleh dibuka. */
    public List<Map<String, Object>> findAll(OpenOrchestratorPrincipal principal, String folderId) {
        return assetRepository.findAll(principal.tenantId(),
                folderAccessService.resolveAssetFolders(principal, folderId));
    }

    /**
     * Buat aset, atau perbarui aset bernama itu DI FOLDER YANG SAMA.
     *
     * <p>Nama yang sama di folder lain adalah aset lain (V30). Tanpa folder —
     * klien lama — yang diperbarui adalah aset bernama itu di folder yang boleh
     * dibuka; yang belum ada dibuat di folder bawaan.
     * assets.create untuk yang baru, assets.update untuk yang sudah ada.
     */
    @Transactional
    public SaveResponse save(OpenOrchestratorPrincipal principal, SaveAssetRequest request) {
        AssetLocation existing = find(principal, request.name(), request.folderId(), false);
        AssetType type = AssetType.parse(request.type());

        if (type == null) {
            throw ApiException.badRequest("Tipe aset tidak dikenal: '" + request.type() + "'.");
        }

        validateValue(type, request.value());
        permissionChecker.requireSave(principal, Permissions.ASSETS, existing != null);

        // Nama pengguna hanya milik Credential. Aset yang berganti tipe dari
        // Credential ke Text tidak boleh membawa nama pengguna yang tidak
        // lagi ditampilkan di mana pun.
        String username = type == AssetType.Credential ? request.username() : null;

        writeAsset(principal, existing, request.name(), type, username, request.value(), request.description(),
                request.scope(), request.folderId());

        return SaveResponse.of(existing == null);
    }

    /**
     * @param sourceFolderId folder ASAL, yang sedang dibuka; kosong berarti aset
     *                       bernama itu di mana pun ia berada
     * @param request        folder TUJUAN
     */
    @Transactional
    public void moveToFolder(OpenOrchestratorPrincipal principal, String name, String sourceFolderId,
                             MoveToFolderRequest request) {
        UUID target = folderAccessService.resolveFolderFilter(principal, request.folderId());

        if (target == null) throw ApiException.badRequest("folderId wajib diisi.");

        AssetLocation asset = require(principal, name, sourceFolderId, false);

        if (asset.folderId().equals(target)) return;

        // Diperiksa lebih dulu, bukan dibiarkan ditolak indeks unik: yang itu
        // hanya menghasilkan "terjadi kesalahan di server".
        if (!assetRepository.findLocations(principal.tenantId(), name, Set.of(target)).isEmpty()) {
            throw ApiException.conflict("Folder tujuan sudah punya aset bernama '" + name + "'.");
        }

        assetRepository.moveToFolder(principal.tenantId(), asset.id(), target);
    }

    /**
     * Aset rahasia dibuka di sini SAJA.
     *
     * <p>Untuk Credential, {@code value} adalah kata sandinya — sama seperti
     * sebelum kredensial menjadi aset, jadi Get Asset yang sudah membaca aset
     * Credential tetap menerima hal yang sama — dan {@code username} ikut.
     */
    public Map<String, Object> getValue(OpenOrchestratorPrincipal principal, String name, String folderId) {
        Map<String, Object> row = readValue(principal, require(principal, name, folderId, false));

        AssetType type = AssetType.parse((String) row.get("type"));
        String storedValue = (String) row.get("valueText");

        // HashMap, bukan Map.of: nilainya boleh null, dan Map.of melempar
        // NullPointerException untuk nilai null. Aset yang ada tapi kosong
        // adalah keadaan yang sah. Bukan record: "username" hanya ada untuk
        // Credential, dan klien membedakan "tidak ada" dari "null".
        Map<String, Object> value = new HashMap<>();
        value.put("name", name);
        value.put("type", row.get("type"));
        value.put("value", type != null && type.isSecret() ? secretBox.unprotect(storedValue) : storedValue);

        if (type == AssetType.Credential) value.put("username", row.get("username"));

        return value;
    }

    public void delete(OpenOrchestratorPrincipal principal, String name, String folderId) {
        assetRepository.delete(principal.tenantId(), require(principal, name, folderId, false).id());
    }

    // -----------------------------------------------------------------
    // Kredensial
    //
    // Sejak V3 kredensial adalah aset bertipe Credential. Jalur di bawah ini
    // tetap ada untuk activity Get Credential dan klien lama; semuanya
    // bekerja pada aset yang sama dengan yang tampil di halaman Aset.
    // -----------------------------------------------------------------

    public List<Map<String, Object>> findCredentials(OpenOrchestratorPrincipal principal, String folderId) {
        return assetRepository.findCredentials(principal.tenantId(),
                folderAccessService.resolveAssetFolders(principal, folderId));
    }

    @Transactional
    public void saveCredential(OpenOrchestratorPrincipal principal, SaveCredentialRequest request) {
        AssetLocation existing = find(principal, request.name(), null, false);

        permissionChecker.requireSave(principal, Permissions.ASSETS, existing != null);

        // Dulu kredensial dan aset punya daftar nama sendiri-sendiri; sekarang
        // satu. Menyimpan kredensial di atas aset Text bernama sama akan
        // menimpa nilai yang dipakai proses lain tanpa ada yang memintanya.
        if (existing != null && !isCredential(existing)) {
            throw ApiException.conflict(
                    "Nama '" + request.name() + "' sudah dipakai aset bertipe " + existing.type() + ".");
        }

        writeAsset(principal, existing, request.name(), AssetType.Credential, request.username(), request.password(),
                request.description(), SaveAssetRequest.DEFAULT_SCOPE, null);
    }

    public CredentialValueResponse getCredentialValue(OpenOrchestratorPrincipal principal, String name,
                                                      String folderId) {
        Map<String, Object> row = readValue(principal, require(principal, name, folderId, true));

        return new CredentialValueResponse(
                (String) row.get("username"),
                secretBox.unprotect((String) row.get("valueText")));
    }

    /** Hanya aset bertipe Credential: menghapus lewat jalur kredensial tidak boleh mengenai aset lain. */
    public void deleteCredential(OpenOrchestratorPrincipal principal, String name, String folderId) {
        assetRepository.delete(principal.tenantId(), require(principal, name, folderId, true).id());
    }

    // -----------------------------------------------------------------
    // Alat
    // -----------------------------------------------------------------

    /**
     * Aset yang dimaksud sebuah nama, hanya di folder yang boleh dibuka.
     *
     * <p>Nama yang ada di beberapa folder, kalau permintaannya tidak menyebut
     * folder: yang di folder job yang sedang dikerjakan robot itu lebih dulu,
     * lalu aturan yang sama dengan proses ({@link FolderLocations#resolve}) —
     * folder bawaan, atau 409.
     *
     * @return null kalau tidak ada di folder-folder itu
     */
    private AssetLocation find(OpenOrchestratorPrincipal principal, String name, String folderId,
                               boolean credentialOnly) {
        Set<UUID> folderIds = folderAccessService.resolveAssetFolders(principal, folderId);
        Map<UUID, AssetLocation> byFolder = new LinkedHashMap<>();

        for (AssetLocation location : assetRepository.findLocations(principal.tenantId(), name, folderIds)) {
            if (!credentialOnly || isCredential(location)) byFolder.put(location.folderId(), location);
        }

        if (byFolder.size() > 1) {
            for (UUID jobFolder : folderAccessService.currentJobFolders(principal)) {
                if (byFolder.containsKey(jobFolder)) return byFolder.get(jobFolder);
            }
        }

        List<FolderLocation> folders = byFolder.values().stream()
                .map(location -> new FolderLocation(location.folderId(), location.isDefault()))
                .toList();

        return byFolder.get(FolderLocations.resolve(folders, null,
                "Aset '" + name + "' ada di beberapa folder. Sebutkan foldernya."));
    }

    private AssetLocation require(OpenOrchestratorPrincipal principal, String name, String folderId,
                                  boolean credentialOnly) {
        AssetLocation asset = find(principal, name, folderId, credentialOnly);

        if (asset == null) {
            throw ApiException.notFound((credentialOnly ? "Kredensial '" : "Aset '") + name
                    + "' tidak ada di folder yang boleh Anda buka.");
        }

        return asset;
    }

    private Map<String, Object> readValue(OpenOrchestratorPrincipal principal, AssetLocation asset) {
        return assetRepository.findValue(principal.tenantId(), asset.id())
                .orElseThrow(() -> ApiException.notFound("Aset tidak ada."));
    }

    private static boolean isCredential(AssetLocation asset) {
        return AssetType.parse(asset.type()) == AssetType.Credential;
    }

    /**
     * Buat atau perbarui satu aset.
     *
     * <p>Rahasia yang DIKOSONGKAN saat menyunting berarti "biarkan yang lama",
     * bukan "hapus". Layar tidak pernah menerima isi rahasia, jadi isian kata
     * sandi di dialog sunting selalu mulai kosong; memperlakukannya sebagai
     * penghapusan berarti setiap orang yang hanya membetulkan keterangan
     * diam-diam menghapus kata sandinya — dan yang tahu pertama kali adalah
     * robot yang gagal masuk.
     *
     * <p>Hanya kalau tipenya TETAP. Aset yang berganti tipe menerima nilai
     * yang baru apa adanya: teks polos yang tiba-tiba dianggap tersandi tidak
     * akan pernah bisa dibuka.
     *
     * @param existing aset yang diperbarui, atau null untuk yang baru
     * @param folderId folder aset baru; kosong berarti folder bawaan
     */
    private void writeAsset(OpenOrchestratorPrincipal principal, AssetLocation existing, String name, AssetType type,
                            String username, String value, String description, String scope, String folderId) {

        UUID tenantId = principal.tenantId();
        String storedValue = type.isSecret() ? secretBox.protect(value) : value;

        if (existing == null) {
            UUID folder = folderAccessService.resolveFolderFilter(principal, folderId);

            assetRepository.insert(tenantId, name, type.name(), username, storedValue, description, scope,
                    folder != null ? folder : folderAccessService.requireDefaultFolder(principal));
            return;
        }

        boolean keepStoredValue = type.isSecret()
                && (value == null || value.isEmpty())
                && type == AssetType.parse(existing.type());

        assetRepository.update(tenantId, existing.id(), type.name(), username, storedValue, keepStoredValue,
                description, scope);
    }

    /**
     * Nilai bertipe angka dan boolean diperiksa DI SINI, bukan dibiarkan
     * meledak nanti di dalam robot yang sedang berjalan. Kegagalan di sini
     * dilihat orang yang baru saja mengetiknya; kegagalan di sana dilihat
     * sebagai automasi yang berhenti di tengah malam.
     */
    static void validateValue(AssetType type, String value) {
        if (value == null || value.isEmpty()) return;

        if (type == AssetType.Integer) {
            try {
                Long.parseLong(value.trim());
            } catch (NumberFormatException e) {
                throw ApiException.badRequest("Aset bertipe Integer harus berisi bilangan bulat.");
            }
        }

        if (type == AssetType.Bool) {
            String trimmed = value.trim();

            if (!trimmed.equalsIgnoreCase(BOOLEAN_TRUE) && !trimmed.equalsIgnoreCase(BOOLEAN_FALSE)) {
                throw ApiException.badRequest("Aset bertipe Bool harus berisi true atau false.");
            }
        }
    }
}
