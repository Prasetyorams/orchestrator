package com.openorchestrator.dto.response;

import java.util.List;

/**
 * Jawaban GET /api/health.
 *
 * <p>{@code contract} dan {@code capabilities} dibaca robot v1 sebelum memakai
 * kemampuan tambahan; {@code apiVersions} dibaca Robot Agent untuk memilih
 * antara v1 (akun pengguna) dan v2 (/api/agent, machine key). Robot lama
 * mengabaikan ketiganya.
 */
public record HealthResponse(String product, String status, String time, int contract, List<String> capabilities,
                             List<Integer> apiVersions) {

    static final String PRODUCT = "OpenOrchestrator";
    static final String STATUS_OK = "OK";

    /** Tingkat kontrak robot v1 yang dikenali klien robot (lihat ROBOT-API.md 1). */
    static final int CONTRACT = 2;

    static final List<String> CAPABILITIES = List.of(
            "jobs.next.package",   // jobs/next menyebut paket, versi, titik masuk, SHA-256, folder
            "packages.sha256",     // SHA-256 isi paket di daftar paket dan di jobs/next
            "heartbeat.commands",  // jawaban denyut membawa StopJob
            "jobs.state.guard",    // POST state menolak (409) RUNNING sesudah STOPPING dan menghidupkan job selesai
            "jobs.pause",          // denyut membaca pausedJobId/pauseSource; jawabannya membawa PauseJob dan ResumeJob
            "jobs.kill",           // jawaban denyut membawa KillJob (BERSAMA StopJob) untuk job yang diminta dimatikan paksa
            "agent.triggers",      // GET /api/agent/triggers: jadwal yang bisa jalan di mesin agent
            "assistant.signin",    // Open Assistant masuk lewat dasbor (/assistant/connect + /api/auth/assistant)
            "assistant.publish",   // token Open Assistant boleh POST /api/packages dan /api/libraries kalau peran penggunanya punya packages.create
            "folder.machines",     // V12: mesin didaftarkan per folder; hanya mesin terdaftar yang mengambil job folder itu
            "robots.resolution",   // V13: robots[] di login agent membawa resolutionWidth/Height/Depth
            "heartbeat.busyLocal", // V14: denyut v1/v2 boleh menyebut busyLocal; robot itu tidak diberi job
            "logs.trigger",        // V14: POST /api/logs menerima trigger per baris (manual, local-schedule)
            "packages.versionConflict", // POST /api/packages menolak versi yang sudah ada: 409 PACKAGE_VERSION_EXISTS
            "queues.jobRelease",   // V15: butir yang diambil Executor dilepas saat job-nya FAULTED/STOPPED; hasil untuk butir yang tak lagi IN_PROGRESS ditolak 409
            "packages.upload.binary", // POST /api/packages menerima multipart/form-data (bagian file + medan yang sama)
            "triggers.calendar",  // V16: pemicu bisa memakai kalender hari non-kerja; /api/agent/triggers membawa nonWorkingDays
            "packages.manualUpload", // V17: POST /api/packages/upload (dasbor); daftar paket membawa source (STUDIO/MANUAL_UPLOAD); hapus versi yang dipakai 409 PACKAGE_IN_USE
            "libraries.feed",      // V20: /api/libraries (unggah .nupkg library, daftar, unduh, hapus); klaim job membawa libraries[]; GET /api/agent/libraries/{id}/{version}/content
            "agent.ws",            // GET /api/agent/ws: WebSocket per mesin, petunjuk jobAvailable/command/settingsChanged; polling tetap jadi cadangan
            "logs.fields",         // V22: baris POST /api/agent/logs boleh membawa fields (nama → teks); disimpan, tampil, dan bisa disaring di Catatan
            "jobs.sessionPolicy",  // V23: sessionPolicy per pemicu dan per job (POST /api/jobs, /api/triggers); klaim mengirim yang berlaku
            "agent.activityFeed",  // V24: feed library juga menyimpan paket activity; agent mengunduh dependensi job-nya lewat /api/agent/libraries/... atau /api/agent/activities/...
            "triggers.queue",      // V25: pemicu jenis Queue (queueName, minNumberOfItems, itemsActivationThreshold, maxNumberOfPendingAndRunningJobsAllowed, checkIntervalSeconds); klaim membawa triggerType dan queueName
            "agent.autoUpdate",    // V26: denyut membawa agentUpdate; GET /api/agent/updates/{version}/content; POST /api/agent/update-status
            "assets.folderValue",  // V30: nama aset unik per folder; GET /api/assets|credentials/{name}/value menerima ?folderId=
            "agent.backgroundProcesses", // V31: klaim membaca acceptForeground/acceptBackground dan membawa isBackground; job background paralel per mesin
            "robots.backgroundSessionMode", // V32: robots[] di login agent membawa backgroundSessionMode (UserSession, Session0RobotAccount, Session0LocalService)
            "jobs.local");         // V39: POST /api/jobs/local mendaftarkan jalan lokal Open Assistant sebagai job RUNNING

    static final List<Integer> API_VERSIONS = List.of(1, 2);

    public static HealthResponse up(String time) {
        return new HealthResponse(PRODUCT, STATUS_OK, time, CONTRACT, CAPABILITIES, API_VERSIONS);
    }
}
