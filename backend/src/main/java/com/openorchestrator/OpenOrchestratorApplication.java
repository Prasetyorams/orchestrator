package com.openorchestrator;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.autoconfigure.security.servlet.UserDetailsServiceAutoConfiguration;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

/**
 * OpenOrchestrator: orchestrator untuk Open Studio dan Open Assistant.
 *
 * Mengelola robot, proses, pekerjaan, antrean, aset, dan catatan jalannya
 * automasi — dan menerima kiriman log dari Open Assistant maupun Studio.
 *
 * <p>UserDetailsServiceAutoConfiguration dimatikan: pemanggil dikenali dari
 * token JWT, bukan dari daftar pengguna Spring Security. Tanpa ini Spring Boot
 * membuat pengguna bawaan "user" yang tidak pernah dipakai dan mencetak kata
 * sandi acaknya ke catatan server setiap kali aplikasi naik.
 */
@SpringBootApplication(exclude = UserDetailsServiceAutoConfiguration.class)
@ConfigurationPropertiesScan
public class OpenOrchestratorApplication {

    public static void main(String[] args) {
        SpringApplication.run(OpenOrchestratorApplication.class, args);
    }
}
