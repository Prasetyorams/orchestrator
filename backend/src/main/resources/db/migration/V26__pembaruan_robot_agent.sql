-- Pembaruan otomatis Robot Agent (V26), ala UiPath.
--
-- Pemasang (OpenStudioSetup.exe) per versi diunggah ke Orchestrator. Isinya
-- disimpan sebagai berkas di folder pembaruan (openorchestrator.agent-updates.dir),
-- bukan di basis data: ratusan MB per versi tidak perlu ikut setiap cadangan
-- dan tidak perlu dibaca utuh ke memori saat diunduh banyak mesin sekaligus.
CREATE TABLE agent_updates (
    id            UUID PRIMARY KEY,
    tenant_id     UUID          NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    version       VARCHAR(64)   NOT NULL,
    file_name     VARCHAR(255),
    size_bytes    BIGINT        NOT NULL,
    sha256        VARCHAR(64)   NOT NULL,
    release_notes VARCHAR(2000),
    uploaded_by   VARCHAR(160),
    uploaded_at   TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_agent_updates_tenant_version ON agent_updates (tenant_id, version);

-- Versi sasaran seluruh penyewa; NULL = tidak ada pembaruan.
ALTER TABLE tenants
    ADD COLUMN agent_update_version VARCHAR(64),
    ADD COLUMN agent_update_force   BOOLEAN NOT NULL DEFAULT FALSE;

-- Per mesin: agent_update_version NULL = ikut penyewa, 'none' = jangan
-- diperbarui, selain itu versi yang dipatok untuk mesin ini (dengan
-- agent_update_force-nya sendiri). Sisanya laporan terakhir dari agent.
ALTER TABLE machines
    ADD COLUMN agent_update_version     VARCHAR(64),
    ADD COLUMN agent_update_force       BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN agent_update_id          VARCHAR(100),
    ADD COLUMN agent_update_state       VARCHAR(24),
    ADD COLUMN agent_update_from        VARCHAR(64),
    ADD COLUMN agent_update_target      VARCHAR(64),
    ADD COLUMN agent_update_error       VARCHAR(60),
    ADD COLUMN agent_update_message     VARCHAR(400),
    ADD COLUMN agent_update_reported_at TIMESTAMPTZ;
