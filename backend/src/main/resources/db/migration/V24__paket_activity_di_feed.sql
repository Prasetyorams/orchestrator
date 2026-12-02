-- Paket activity di feed library (V24).
--
-- Feed library kini juga menerima paket activity (.nupkg dengan DLL di
-- lib/net4x/, tanpa tag "OpenStudio Library"). Robot Agent mengunduhnya
-- sendiri saat dependensi project.json job-nya belum ada di mesin, lewat
-- endpoint unduh library yang sama — jaringan tanpa feed NuGet lain tidak
-- perlu berbagi folder.
--
-- Activity TIDAK dikirim di libraries[] klaim (yang itu ditaruh robot di
-- folder extensions sebagai library), tetapi dicatat di job_libraries supaya
-- mesin yang memegang job-nya boleh mengunduhnya.
ALTER TABLE libraries ADD COLUMN kind VARCHAR(16) NOT NULL DEFAULT 'Library'
    CHECK (kind IN ('Library', 'Activity'));
