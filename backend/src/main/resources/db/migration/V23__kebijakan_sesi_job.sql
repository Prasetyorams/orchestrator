-- Kebijakan sesi sesudah job per pemicu dan per job (V23).
--
-- Robot sudah punya kebijakan bawaan (robots.session_policy, V8). Pemicu dan
-- Start Job kini boleh menimpanya: Logoff (Robot Agent me-log off sesi yang
-- dibuatnya sendiri) atau KeepLoggedIn. NULL = ikut robot ("Inherited").
-- Job hasil pemicu mewarisi kebijakan pemicunya saat dibuat; Jalankan Ulang
-- dan percobaan ulang mewarisi kebijakan job lamanya.
ALTER TABLE triggers ADD COLUMN session_policy VARCHAR(24)
    CHECK (session_policy IN ('Logoff', 'KeepLoggedIn'));

ALTER TABLE jobs ADD COLUMN session_policy VARCHAR(24)
    CHECK (session_policy IN ('Logoff', 'KeepLoggedIn'));
