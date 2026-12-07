-- V34: pengguna lokal wajib mengganti kata sandinya saat masuk berikutnya.
--
-- Dipasang pengelola saat membuat pengguna lokal atau mereset sandinya — sandi
-- itu diketahui pengelolanya, jadi pemilik akun menggantinya dengan sandi yang
-- hanya ia sendiri yang tahu. Dilepas saat pemiliknya mengganti sandi sendiri.
--
-- Selama terpasang, token pengguna itu hanya berlaku untuk membaca profilnya,
-- mengganti sandi, dan keluar (PermissionInterceptor); masuk dari klien selain
-- dasbor ditolak. Akun Windows AD tidak punya sandi lokal dan tidak pernah memakainya.
--
-- Bawaan FALSE: pengguna yang sudah ada tidak terkena apa pun.

ALTER TABLE users ADD COLUMN must_change_password BOOLEAN NOT NULL DEFAULT FALSE;
