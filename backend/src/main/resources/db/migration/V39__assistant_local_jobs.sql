-- V39: jalan lokal Open Assistant tercatat sebagai job (POST /api/jobs/local).
--
-- Sebelumnya tombol Play (dan jadwal lokal) di Open Assistant hanya terlihat
-- lewat denyut busyLocal dan baris catatan: tidak ada barisnya di jobs, jadi
-- menu Jobs kosong walaupun robotnya bekerja. Kini robot mendaftarkan jalan
-- itu sebagai job yang langsung RUNNING, lalu melaporkan akhirnya lewat
-- POST /api/jobs/{id}/state seperti job biasa.
--
-- local_run_id: kunci yang dibuat robot untuk satu jalan lokal. Kiriman ulang
-- dengan kunci yang sama (jawaban hilang di jaringan) mendapat job yang sama,
-- bukan job kedua.
ALTER TABLE jobs ADD COLUMN local_run_id VARCHAR(64);

CREATE UNIQUE INDEX ux_jobs_local_run ON jobs(tenant_id, robot_name, local_run_id)
    WHERE local_run_id IS NOT NULL;
