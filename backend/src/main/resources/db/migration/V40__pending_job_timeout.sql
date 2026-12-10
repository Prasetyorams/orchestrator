-- Batas waktu menunggu job (V40) — "Schedule ending of job execution" di Start
-- Job dan pemicu waktu. Job yang masih PENDING sesudah sekian menit sejak
-- dibuat tidak diambil robot lagi dan ditandai FAULTED (PendingTimeout).
-- NULL = tanpa batas waktu, seperti sebelumnya. Batas atas 30 hari.
ALTER TABLE jobs
    ADD COLUMN pending_timeout_minutes INTEGER
        CONSTRAINT ck_jobs_pending_timeout CHECK (pending_timeout_minutes BETWEEN 1 AND 43200);

ALTER TABLE triggers
    ADD COLUMN pending_timeout_minutes INTEGER
        CONSTRAINT ck_triggers_pending_timeout CHECK (pending_timeout_minutes BETWEEN 1 AND 43200);

-- Penyapu hanya membaca job menunggu yang punya batas.
CREATE INDEX ix_jobs_pending_timeout ON jobs (created_at)
    WHERE state = 'PENDING' AND pending_timeout_minutes IS NOT NULL;
