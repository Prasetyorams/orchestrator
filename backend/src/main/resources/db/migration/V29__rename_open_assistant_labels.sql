-- JakRunner is now called Open Assistant.
--
-- Only the seeded description of the built-in Robot role is updated, and only
-- when nobody has edited it. Historical logs and alerts keep their original text.
UPDATE roles
   SET description = 'Akun Open Assistant: denyut, mengambil dan melaporkan pekerjaan, catatan, aset, antrean.'
 WHERE description = 'Akun JakRunner: denyut, mengambil dan melaporkan pekerjaan, catatan, aset, antrean.';
