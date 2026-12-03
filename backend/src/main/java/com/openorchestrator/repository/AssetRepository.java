package com.openorchestrator.repository;

import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Repository;

import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;

/**
 * Aset — teks, angka, boolean, rahasia, dan kredensial.
 *
 * <p>Nilai rahasia disimpan SUDAH tersandi. Repository ini tidak tahu cara
 * membukanya dan memang tidak perlu tahu: penyandiannya urusan service, dan
 * kunci yang dipegang lapisan data berarti setiap kueri berpotensi membocorkan
 * nilai polos.
 *
 * <p>Nama aset unik per folder (V30). Yang mencari lewat nama selalu menyebut
 * folder-folder yang boleh dibaca pemanggilnya; yang mengubah memakai id.
 */
@Repository
@RequiredArgsConstructor
public class AssetRepository {

    private static final String CREDENTIAL_TYPE = "Credential";

    private final Database database;

    /**
     * Nilai aset rahasia TIDAK ikut; yang muncul hanya penanda bahwa isinya ada.
     *
     * <p>Nama pengguna aset Credential ikut: itu bukan rahasia, dan tanpa itu
     * daftar kredensial tidak bisa dibedakan satu sama lain.
     */
    public List<Map<String, Object>> findAll(UUID tenantId, Collection<UUID> folderIds) {
        if (folderIds.isEmpty()) return List.of();

        return database.queryRows("""
                SELECT id, name, type, scope, username, description, created_at, updated_at, folder_id,
                       CASE WHEN type IN ('Credential', 'Secret') THEN NULL ELSE value_text END AS value_text,
                       CASE WHEN value_text IS NULL OR value_text = '' THEN FALSE ELSE TRUE END AS has_value
                  FROM assets
                 WHERE tenant_id = ? AND folder_id IN (%s)
                 ORDER BY name
                """.formatted(Database.placeholders(folderIds.size())), withFolders(folderIds, tenantId));
    }

    /**
     * Aset bernama itu di folder-folder tersebut: folder bawaan lebih dulu,
     * lalu yang paling lama — urutan yang sama dengan proses.
     */
    public List<AssetLocation> findLocations(UUID tenantId, String name, Collection<UUID> folderIds) {
        if (folderIds.isEmpty()) return List.of();

        return database.query("""
                SELECT a.id, a.folder_id, f.is_default, a.type
                  FROM assets a
                  JOIN folders f ON f.id = a.folder_id
                 WHERE a.tenant_id = ? AND a.name = ? AND a.folder_id IN (%s)
                 ORDER BY f.is_default DESC, a.created_at
                """.formatted(Database.placeholders(folderIds.size())),
                (rs, rowNumber) -> new AssetLocation(rs.getObject(1, UUID.class), rs.getObject(2, UUID.class),
                        rs.getBoolean(3), rs.getString(4)),
                withFolders(folderIds, tenantId, name));
    }

    public int moveToFolder(UUID tenantId, UUID assetId, UUID folderId) {
        return database.update("UPDATE assets SET folder_id = ? WHERE tenant_id = ? AND id = ?",
                folderId, tenantId, assetId);
    }

    /** Tipe, nama pengguna, dan isi tersimpan (tersandi untuk rahasia). */
    public Optional<Map<String, Object>> findValue(UUID tenantId, UUID assetId) {
        return database.queryRow("SELECT type, username, value_text FROM assets WHERE tenant_id = ? AND id = ?",
                tenantId, assetId);
    }

    /**
     * @param keepStoredValue biarkan value_text yang lama — untuk rahasia yang
     *                        tidak diisi ulang saat disunting. Lihat
     *                        {@code AssetService.writeAsset}.
     */
    public void update(UUID tenantId, UUID assetId, String type, String username, String value,
                       boolean keepStoredValue, String description, String scope) {
        database.update("""
                UPDATE assets
                   SET type = ?, username = ?,
                       value_text = CASE WHEN ? THEN value_text ELSE ? END,
                       description = ?, scope = ?, updated_at = now()
                 WHERE tenant_id = ? AND id = ?
                """, type, username, keepStoredValue, value, description, scope, tenantId, assetId);
    }

    public void insert(UUID tenantId, String name, String type, String username, String value,
                       String description, String scope, UUID folderId) {
        database.update("""
                INSERT INTO assets (id, tenant_id, name, type, username, value_text, description, scope,
                                    folder_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, now(), now())
                """, UUID.randomUUID(), tenantId, name, type, username, value, description, scope, folderId);
    }

    public int delete(UUID tenantId, UUID assetId) {
        return database.update("DELETE FROM assets WHERE tenant_id = ? AND id = ?", tenantId, assetId);
    }

    /**
     * Pandangan ke aset bertipe Credential untuk /api/credentials, yang masih
     * dipanggil klien lama. Kata sandinya (value_text) sengaja tidak ikut dipilih.
     */
    public List<Map<String, Object>> findCredentials(UUID tenantId, Collection<UUID> folderIds) {
        if (folderIds.isEmpty()) return List.of();

        return database.queryRows("""
                SELECT id, name, username, description, created_at
                  FROM assets
                 WHERE tenant_id = ? AND type = ? AND folder_id IN (%s)
                 ORDER BY name
                """.formatted(Database.placeholders(folderIds.size())),
                withFolders(folderIds, tenantId, CREDENTIAL_TYPE));
    }

    private static Object[] withFolders(Collection<UUID> folderIds, Object... leading) {
        List<Object> args = new ArrayList<>(List.of(leading));
        args.addAll(folderIds);

        return args.toArray();
    }
}
