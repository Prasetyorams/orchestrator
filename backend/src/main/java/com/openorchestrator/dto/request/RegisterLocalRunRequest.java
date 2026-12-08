package com.openorchestrator.dto.request;

import com.openorchestrator.common.RequestBodies;

import java.util.Map;

/**
 * Jalan lokal Open Assistant yang didaftarkan sebagai job (POST /api/jobs/local, V39).
 *
 * @param robot          nama robot yang sama dengan di denyutnya
 * @param processName    proses Orchestrator yang dijalankan
 * @param folderId       folder prosesnya; wajib kalau nama proses ada di beberapa folder
 * @param localRunId     kunci satu jalan lokal, dibuat robot; kiriman ulang dengan kunci sama mendapat job yang sama
 * @param trigger        {@code manual} (Play, bawaan) atau {@code local-schedule}
 * @param machineName    komputer tempat jalan itu; bawaannya mesin robot dari denyutnya
 * @param packageVersion versi paket yang benar-benar dijalankan; bawaannya versi proses saat ini
 */
public record RegisterLocalRunRequest(String robot, String processName, String folderId, String localRunId,
                                      String trigger, String machineName, String packageVersion) {

    public static RegisterLocalRunRequest fromBody(Map<String, Object> body) {
        return new RegisterLocalRunRequest(
                RequestBodies.trimmedText(body, "robot"),
                RequestBodies.trimmedText(body, "processName"),
                RequestBodies.trimmedText(body, "folderId"),
                RequestBodies.trimmedText(body, "localRunId"),
                RequestBodies.trimmedText(body, "trigger"),
                RequestBodies.trimmedText(body, "machineName"),
                RequestBodies.trimmedText(body, "packageVersion"));
    }
}
