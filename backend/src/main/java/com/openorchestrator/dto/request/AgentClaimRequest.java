package com.openorchestrator.dto.request;

import com.openorchestrator.common.RequestBodies;

import java.util.Map;

/**
 * Robot Agent meminta job untuk satu robot (POST /api/agent/jobs/claim), dibaca longgar.
 *
 * @param acceptForeground mau menerima job yang memakai layar; tidak dikirim berarti mau
 * @param acceptBackground mau menerima job proses background (V31); tidak dikirim berarti mau
 */
public record AgentClaimRequest(String robotId, boolean acceptForeground, boolean acceptBackground) {

    public static AgentClaimRequest fromBody(Map<String, Object> body) {
        return new AgentClaimRequest(
                RequestBodies.trimmedText(body, "robotId"),
                !Boolean.FALSE.equals(RequestBodies.optionalBool(body, "acceptForeground")),
                !Boolean.FALSE.equals(RequestBodies.optionalBool(body, "acceptBackground")));
    }
}
