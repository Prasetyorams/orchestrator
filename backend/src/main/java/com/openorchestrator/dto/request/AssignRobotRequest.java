package com.openorchestrator.dto.request;

import com.openorchestrator.common.Strings;
import jakarta.validation.constraints.NotNull;

/** Menugaskan robot ke folder (POST /api/folders/{id}/robots). */
public record AssignRobotRequest(
        @NotNull(message = "robotName wajib diisi.")
        String robotName) {

    public AssignRobotRequest {
        robotName = Strings.trimToNull(robotName);
    }
}
