package com.openorchestrator.service;

import com.openorchestrator.dto.request.AgentClaimRequest;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

import static org.junit.jupiter.api.Assertions.assertEquals;

class BackgroundProcessTest {

    @ParameterizedTest
    @DisplayName("project.json: requiresUserInteraction=false berarti proses background; tanpa setelan itu memakai layar")
    @CsvSource(delimiter = '|', textBlock = """
            {"runtimeOptions":{"requiresUserInteraction":false}}                                 | true
            {"runtimeOptions":{"requiresUserInteraction":true},"isBackgroundProcess":true}       | false
            {"requiresUserInteraction":false}                                                    | true
            {"isBackgroundProcess":true}                                                         | true
            {"isBackground":true}                                                                | true
            {"runtimeOptions":{"requiresUserInteraction":"false"}}                               | false
            {"name":"Tagihan"}                                                                   | false
            { rusak                                                                              | false
            """)
    void readsTheProjectSetting(String projectJson, boolean background) throws IOException {
        assertEquals(background, PackageInspector.projectInfo(zip(projectJson)).background());
    }

    @Test
    @DisplayName("klaim tanpa acceptForeground/acceptBackground menerima keduanya")
    void claimAcceptsBothByDefault() {
        assertEquals(new AgentClaimRequest("r1", true, true), AgentClaimRequest.fromBody(Map.of("robotId", "r1")));
        assertEquals(new AgentClaimRequest("r1", false, true),
                AgentClaimRequest.fromBody(Map.of("robotId", "r1", "acceptForeground", false, "acceptBackground", true)));
    }

    @Test
    @DisplayName("batas job background: yang lebih kecil antara mesin dan agent; agent lama tidak punya")
    void backgroundLimit() {
        assertEquals(3, AgentAuthService.effectiveBackgroundJobs(8, 3));
        assertEquals(2, AgentAuthService.effectiveBackgroundJobs(2, 8));
        assertEquals(0, AgentAuthService.effectiveBackgroundJobs(8, null));
        assertEquals(0, AgentAuthService.effectiveBackgroundJobs(8, -1));
    }

    private static byte[] zip(String projectJson) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(out)) {
            zip.putNextEntry(new ZipEntry("project.json"));
            zip.write(projectJson.getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
        }
        return out.toByteArray();
    }
}
