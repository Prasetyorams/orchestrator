package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.dto.request.CreateRobotRequest;
import com.openorchestrator.dto.request.UpdateRobotRequest;
import com.openorchestrator.repository.AlertRepository;
import com.openorchestrator.repository.JobRepository;
import com.openorchestrator.repository.LogRepository;
import com.openorchestrator.repository.MachineRepository;
import com.openorchestrator.repository.RobotRepository;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import com.openorchestrator.support.RecordingDatabase;
import com.openorchestrator.support.TestFolderAccess;
import com.openorchestrator.support.TestProperties;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Tempat proses background robot berjalan (V32): sesi akun robot, atau Session 0. */
class BackgroundSessionModeTest {

    private static final String ROBOT_ACCOUNT = "Session0RobotAccount";
    private static final String LOCAL_SERVICE = "Session0LocalService";

    private final RecordingDatabase database = new RecordingDatabase();
    private final OpenOrchestratorPrincipal principal =
            new OpenOrchestratorPrincipal(UUID.randomUUID(), UUID.randomUUID(), "admin", "Administrator");

    private RobotService service() {
        return new RobotService(new RobotRepository(database, TestProperties.defaults()), new MachineRepository(database),
                new JobRepository(database), new AlertRepository(database), new LogRepository(database),
                TestFolderAccess.permitAll(), null);
    }

    private static CreateRobotRequest create(String mode) {
        return new CreateRobotRequest("VM-ROBOT-01", null, null, "Unattended", null, null, ".\\robot", null, true,
                null, null, null, null, mode);
    }

    private static UpdateRobotRequest update(Boolean passwordLocal, String mode) {
        return new UpdateRobotRequest(null, null, null, null, null, null, passwordLocal, null, null, null, null, mode);
    }

    private void stored(String account, boolean hasPassword, String mode) {
        Map<String, Object> robot = new HashMap<>();
        robot.put("id", UUID.randomUUID().toString());
        robot.put("name", "VM-ROBOT-01");
        robot.put("type", "Unattended");
        robot.put("sessionPolicy", "Logoff");
        robot.put("windowsUsername", account);
        robot.put("hasWindowsPassword", hasPassword);
        robot.put("windowsPasswordLocal", false);
        robot.put("backgroundSessionMode", mode);
        database.answerRow("AS has_windows_password, windows_password_local", robot);
    }

    private void assertRejected(UpdateRobotRequest request) {
        ApiException error = assertThrows(ApiException.class, () -> service().update(principal, "VM-ROBOT-01", request));
        assertEquals(HttpStatus.BAD_REQUEST, error.status());
        assertTrue(database.statementsContaining("UPDATE robots").isEmpty());
    }

    /** [mode yang disimpan, apakah penahanan karena gagal login dilepas]. */
    private List<Object> saved() {
        List<Object> args = database.argumentsOf("UPDATE robots");
        return List.of(args.get(10), args.get(14));
    }

    @Test
    @DisplayName("robot baru tanpa mode: sesi Windows akun robot")
    void createDefaultsToUserSession() {
        service().create(principal, create(null));
        assertTrue(database.argumentsOf("INSERT INTO robots").contains("UserSession"));
    }

    @Test
    @DisplayName("robot baru: Local Service tidak butuh sandi, akun robot butuh")
    void createNeedsPasswordForRobotAccount() {
        assertThrows(ApiException.class, () -> service().create(principal, create(ROBOT_ACCOUNT)));
        assertTrue(database.statementsContaining("INSERT INTO robots").isEmpty());

        service().create(principal, create(LOCAL_SERVICE));
        assertTrue(database.argumentsOf("INSERT INTO robots").contains(LOCAL_SERVICE));
    }

    @Test
    @DisplayName("sandi yang sudah tersimpan cukup; mengganti mode memberi robot yang ditahan kesempatan lagi")
    void updateUsesStoredPassword() {
        stored(".\\robot", true, "UserSession");
        service().update(principal, "VM-ROBOT-01", update(null, ROBOT_ACCOUNT));
        assertEquals(List.of(ROBOT_ACCOUNT, true), saved());
    }

    @Test
    @DisplayName("mode tidak dikirim: yang tersimpan dipertahankan, dan penahanan tidak dilepas")
    void updateKeepsStoredMode() {
        stored(".\\robot", true, ROBOT_ACCOUNT);
        service().update(principal, "VM-ROBOT-01", update(null, null));
        assertEquals(List.of(ROBOT_ACCOUNT, false), saved());
    }

    @Test
    @DisplayName("tanpa sandi, atau tanpa akun Windows: ditolak")
    void updateRejectsMissingAccount() {
        stored(".\\robot", false, "UserSession");
        assertRejected(update(null, ROBOT_ACCOUNT));

        stored(null, true, "UserSession");
        assertRejected(update(null, ROBOT_ACCOUNT));
    }

    @Test
    @DisplayName("sandi dipindah ke mesin robot selagi modenya Session 0 akun robot: ditolak")
    void updateRejectsMovingPasswordAway() {
        stored(".\\robot", true, ROBOT_ACCOUNT);
        assertRejected(update(true, null));
    }
}
