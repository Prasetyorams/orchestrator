-- V38: nama produk lisensi menjadi "Robot Attended" dan "Robot Unattended".
--
-- Isian awal V2 masih memakai nama lama JakForge, dan V7 (ganti nama sistem)
-- hanya mengganti teks ForgeHub. V2 sengaja tidak diubah: Flyway menyimpan
-- checksum-nya. Yang diganti hanya baris yang teksnya masih persis isian
-- awal; nama yang sudah disunting dibiarkan.
--
-- Kata "Attended"/"Unattended" tetap ada: jumlah Terpakai dihitung dari kata
-- itu (TenantService.findLicenses).
UPDATE licenses SET product = 'Robot Attended'   WHERE product = 'JakForge Attended';
UPDATE licenses SET product = 'Robot Unattended' WHERE product = 'JakForge Unattended';
