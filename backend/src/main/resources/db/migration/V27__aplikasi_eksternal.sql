-- Aplikasi eksternal (V27), ala External Applications di UiPath Orchestrator.
--
-- Sistem lain masuk dengan OAuth 2.0 Client Credentials (POST /api/oauth/token)
-- lalu memicu job unattended lewat /api/external/v1. Tokennya bukan token
-- pengguna: kuncinya sendiri, issuer/audience sendiri, dan hanya berlaku di
-- /api/external/v1.
CREATE TABLE external_apps (
    id                 UUID PRIMARY KEY,
    tenant_id          UUID          NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name               VARCHAR(120)  NOT NULL,
    description        VARCHAR(400),
    client_id          VARCHAR(64)   NOT NULL UNIQUE,
    -- BCrypt dari client secret; secret aslinya tidak pernah disimpan.
    -- NULL sesudah aplikasinya dihapus.
    client_secret_hash VARCHAR(100),
    status             VARCHAR(16)   NOT NULL DEFAULT 'Active'
                       CHECK (status IN ('Active', 'Inactive', 'Deleted')),
    token_ttl_seconds  INTEGER       NOT NULL DEFAULT 900 CHECK (token_ttl_seconds BETWEEN 60 AND 86400),
    -- Naik setiap aplikasi dinonaktifkan, secret-nya diganti, atau dihapus:
    -- token yang membawa angka lama langsung ditolak, walau belum kedaluwarsa.
    token_generation   INTEGER       NOT NULL DEFAULT 1,
    created_by         VARCHAR(160),
    created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
    last_token_at      TIMESTAMPTZ,
    last_used_at       TIMESTAMPTZ,
    secret_created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    -- NULL = secret tidak kedaluwarsa.
    secret_expires_at  TIMESTAMPTZ,
    deleted_at         TIMESTAMPTZ
);

-- Nama unik per penyewa di antara yang belum dihapus.
CREATE UNIQUE INDEX uq_external_apps_tenant_name ON external_apps (tenant_id, lower(name)) WHERE status <> 'Deleted';
CREATE INDEX ix_external_apps_tenant ON external_apps (tenant_id, created_at DESC);

CREATE TABLE external_app_scopes (
    app_id UUID        NOT NULL REFERENCES external_apps(id) ON DELETE CASCADE,
    scope  VARCHAR(40) NOT NULL
           CHECK (scope IN ('processes:read', 'jobs:read', 'jobs:create', 'jobs:cancel', 'folders:read')),
    PRIMARY KEY (app_id, scope)
);

-- Batasan akses: folder dan proses yang SUDAH ADA (bukan salinannya).
CREATE TABLE external_app_folders (
    app_id    UUID NOT NULL REFERENCES external_apps(id) ON DELETE CASCADE,
    folder_id UUID NOT NULL REFERENCES folders(id) ON DELETE CASCADE,
    PRIMARY KEY (app_id, folder_id)
);

CREATE TABLE external_app_processes (
    app_id     UUID NOT NULL REFERENCES external_apps(id) ON DELETE CASCADE,
    process_id UUID NOT NULL REFERENCES processes(id) ON DELETE CASCADE,
    PRIMARY KEY (app_id, process_id)
);

-- Job yang dibuat sebuah aplikasi: aplikasi hanya melihat dan membatalkan
-- job-nya sendiri. Idempotency-Key mencegah job ganda saat permintaan diulang.
CREATE TABLE external_app_jobs (
    job_id          UUID         PRIMARY KEY REFERENCES jobs(id) ON DELETE CASCADE,
    app_id          UUID         NOT NULL REFERENCES external_apps(id) ON DELETE CASCADE,
    idempotency_key VARCHAR(100),
    request_sha256  VARCHAR(64),
    created_at      TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX uq_external_app_jobs_key ON external_app_jobs (app_id, idempotency_key)
    WHERE idempotency_key IS NOT NULL;
CREATE INDEX ix_external_app_jobs_app ON external_app_jobs (app_id, created_at DESC);

-- Job yang hanya boleh diambil Robot Agent dengan robot Unattended — tidak
-- pernah oleh robot attended (Open Assistant) lewat /api/jobs/next.
ALTER TABLE jobs ADD COLUMN unattended_only BOOLEAN NOT NULL DEFAULT FALSE;

-- Jejak panggilan aplikasi eksternal di audit yang sudah ada (Tenant › Audit).
-- Tanpa secret, token, header Authorization, atau argumen proses.
ALTER TABLE audit_logs
    ADD COLUMN external_app_id UUID REFERENCES external_apps(id) ON DELETE SET NULL,
    ADD COLUMN http_status     SMALLINT,
    ADD COLUMN correlation_id  VARCHAR(64),
    ADD COLUMN error_code      VARCHAR(60),
    ADD COLUMN resource_id     VARCHAR(100);

CREATE INDEX ix_audit_logs_external_app ON audit_logs (external_app_id, id DESC) WHERE external_app_id IS NOT NULL;
