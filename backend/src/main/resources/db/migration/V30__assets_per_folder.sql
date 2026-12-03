-- Asset names (credentials included) are now unique PER FOLDER, like processes
-- and triggers since V5: "SapLogin" may exist in both DEV and PROD.
--
-- V5 kept assets unique per tenant because Studio and the robots had no way to
-- name a folder. They now send ?folderId=; requests that only name the asset
-- are resolved by AssetService.
--
-- No rows change: names that are unique per tenant are also unique per folder.
ALTER TABLE assets DROP CONSTRAINT uq_assets_tenant_name;
ALTER TABLE assets ADD CONSTRAINT uq_assets_folder_name UNIQUE (tenant_id, folder_id, name);

-- Lookups by name alone cannot use the unique index above, which starts with the folder.
CREATE INDEX ix_assets_tenant_name ON assets(tenant_id, name);
