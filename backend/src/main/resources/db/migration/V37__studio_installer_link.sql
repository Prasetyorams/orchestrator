-- V37: tautan unduh installer Open Studio, per penyewa.
--
-- Admin mengisinya di Tenant › Setelan › Umum; setiap pengguna yang sudah
-- masuk melihatnya di menu profil. Orchestrator hanya menyimpan URL ke tempat
-- berkasnya berada (mis. GitHub Release atau server berkas) — berkas
-- installernya sendiri tidak diunggah ke sini.
--
-- url NULL = tautannya dihapus; barisnya tetap ada supaya "terakhir diubah
-- oleh siapa" tidak hilang.
CREATE TABLE studio_installer_settings (
    tenant_id   UUID           PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    url         VARCHAR(2000),
    updated_at  TIMESTAMPTZ    NOT NULL DEFAULT now(),
    updated_by  VARCHAR(160)
);
