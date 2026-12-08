-- ---------------------------------------------------------------------
-- V36: proses baru tidak lagi diulang otomatis kecuali diminta.
--
-- Bawaan processes.max_retries turun dari 1 ke 0. Hanya bawaan untuk proses
-- yang dibuat SESUDAH ini; proses yang sudah ada tetap memakai nilainya
-- sendiri (diubah lewat Ubah proses → Percobaan ulang otomatis).
-- ---------------------------------------------------------------------

ALTER TABLE processes ALTER COLUMN max_retries SET DEFAULT 0;
