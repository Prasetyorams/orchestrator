-- Pemicu antrean (V25), ala Queue Trigger UiPath.
--
-- Pemicu jenis 'Queue' tidak punya jadwal (next_run_at NULL, jadi penjadwal
-- waktu tidak menyentuhnya). Ia dinilai saat butir masuk ke antreannya dan
-- tiap check_interval_seconds: job yang dibuat = min(1 + (butir NEW - minimum)
-- / ambang, maksimum) dikurangi job pemicu itu yang masih aktif.
ALTER TABLE triggers
    ADD COLUMN queue_name                                     VARCHAR(200),
    ADD COLUMN min_number_of_items                            INTEGER,
    ADD COLUMN items_activation_threshold                     INTEGER,
    ADD COLUMN max_number_of_pending_and_running_jobs_allowed INTEGER,
    ADD COLUMN check_interval_seconds                         INTEGER,
    ADD COLUMN last_checked_at                                TIMESTAMPTZ;

CREATE INDEX ix_triggers_queue ON triggers(tenant_id, queue_name) WHERE type = 'Queue';

-- Pemicu yang membuat job itu (waktu maupun antrean) dan antreannya. Job
-- aktif per pemicu dihitung dari sini; klaim agent menyebut asal pemicunya.
ALTER TABLE jobs
    ADD COLUMN trigger_id UUID REFERENCES triggers(id) ON DELETE SET NULL,
    ADD COLUMN queue_name VARCHAR(200);

CREATE INDEX ix_jobs_trigger ON jobs(trigger_id) WHERE trigger_id IS NOT NULL;
