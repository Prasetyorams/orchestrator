-- Field log dari robot (V22).
--
-- Robot Open Studio mengirim "fields" di baris POST /api/agent/logs: padanan
-- Add/Remove Log Fields, yang dipakai REFramework untuk menandai baris per
-- proses dan per transaksi (logF_BusinessProcessName, logF_TransactionStatus,
-- logF_TransactionID, ...). Objek datar nama → teks; NULL = baris tanpa field.
ALTER TABLE logs ADD COLUMN fields JSONB;

-- Saringan "field = nilai" di halaman Catatan memakai fields @> {...}.
-- Hanya baris yang membawa field yang masuk indeks.
CREATE INDEX ix_logs_fields ON logs USING gin (fields jsonb_path_ops) WHERE fields IS NOT NULL;
