-- ---------------------------------------------------------------------
-- V35: seorang pengguna bisa memegang lebih dari satu peran.
--
-- users.roles memuat SEMUA peran pengguna (nama, seperti users.role). Izinnya
-- adalah gabungan izin semua peran itu; Administrator di antaranya tetap
-- berarti semuanya.
--
-- users.role tetap ada sebagai peran UTAMA = roles[1] (Administrator selalu di
-- depan kalau dipegang). Studio, Open Assistant, robot v1, dan token (klaim
-- "role") masih membaca satu nama; nilainya tidak berubah untuk pengguna yang
-- hanya punya satu peran. Pemeriksaan di bawah menjaga keduanya tetap sejalan.
--
-- Pengguna yang sudah ada mendapat persis perannya yang sekarang.

ALTER TABLE users ADD COLUMN roles TEXT[];

UPDATE users SET roles = ARRAY[role]::TEXT[];

ALTER TABLE users ALTER COLUMN roles SET NOT NULL;

ALTER TABLE users ADD CONSTRAINT ck_users_roles
    CHECK (cardinality(roles) >= 1 AND roles[1] = role AND array_position(roles, NULL) IS NULL);
