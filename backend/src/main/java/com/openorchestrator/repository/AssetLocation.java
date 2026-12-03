package com.openorchestrator.repository;

import java.util.UUID;

/**
 * Satu aset bernama tertentu, dan folder tempatnya.
 *
 * <p>Nama aset unik PER FOLDER (V30), jadi satu nama bisa ada di beberapa
 * folder; yang mana yang dimaksud diputuskan {@code AssetService}.
 */
public record AssetLocation(UUID id, UUID folderId, boolean isDefault, String type) {
}
