package com.openorchestrator.service;

import com.openorchestrator.common.ApiException;
import com.openorchestrator.common.Timestamps;
import com.openorchestrator.dto.response.StudioInstallerResponse;
import com.openorchestrator.repository.StudioInstallerRepository;
import com.openorchestrator.repository.StudioInstallerRepository.LinkRow;
import com.openorchestrator.security.OpenOrchestratorPrincipal;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

import java.net.URI;
import java.net.URISyntaxException;
import java.util.Map;

/**
 * Tautan unduh installer Open Studio (V37), per penyewa.
 *
 * <p>Dibaca setiap pengguna yang sudah masuk (menu profil), diubah oleh peran
 * dengan settings.update (Tenant › Setelan › Umum). Hanya URL yang disimpan;
 * berkas installernya ada di tempat lain.
 *
 * <p>URL-nya dipasang sebagai href di dasbor semua pengguna, jadi yang
 * diterima hanya http/https — {@code javascript:} dan sejenisnya ditolak di
 * sini, bukan hanya di peramban. Nama pengguna/kata sandi di dalam URL juga
 * ditolak: tautannya terlihat oleh semua pengguna penyewa.
 */
@Service
@RequiredArgsConstructor
public class StudioInstallerService {

    static final int MAX_LENGTH = 2000;
    static final String INVALID_CODE = "STUDIO_INSTALLER_URL_INVALID";

    private final StudioInstallerRepository repository;

    public StudioInstallerResponse get(OpenOrchestratorPrincipal principal) {
        LinkRow row = repository.find(principal.tenantId()).orElse(null);
        if (row == null) return new StudioInstallerResponse(null, null, null);
        return new StudioInstallerResponse(row.url(),
                row.updatedAt() == null ? null : Timestamps.format(row.updatedAt()), row.updatedBy());
    }

    /**
     * Simpan tautannya (settings.update — diperiksa PermissionInterceptor).
     * {@code url} kosong atau null menghapus tautannya.
     */
    public StudioInstallerResponse update(OpenOrchestratorPrincipal principal, Map<String, Object> body) {
        Object value = body == null ? null : body.get("url");
        if (value != null && !(value instanceof String)) {
            throw invalid("Tautan installer harus berupa teks.");
        }

        String url = value == null ? null : ((String) value).strip();
        if (url != null && url.isEmpty()) url = null;
        if (url != null) validate(url);

        repository.save(principal.tenantId(), url, principal.username());
        return get(principal);
    }

    static void validate(String url) {
        if (url.length() > MAX_LENGTH) {
            throw invalid("Tautan installer paling panjang " + MAX_LENGTH + " karakter.");
        }
        if (url.chars().anyMatch(c -> Character.isWhitespace(c) || Character.isISOControl(c))) {
            throw invalid("Tautan installer tidak boleh berisi spasi.");
        }

        URI uri;
        try {
            uri = new URI(url);
        } catch (URISyntaxException e) {
            throw invalid("Tautan installer bukan URL yang sah.");
        }

        String scheme = uri.getScheme();
        if (scheme == null || !(scheme.equalsIgnoreCase("https") || scheme.equalsIgnoreCase("http"))) {
            throw invalid("Tautan installer harus diawali https:// atau http://.");
        }
        String authority = uri.getRawAuthority();
        if (authority != null && authority.contains("@")) {
            throw invalid("Tautan installer tidak boleh berisi nama pengguna atau kata sandi.");
        }
        if (uri.getHost() == null || uri.getHost().isBlank()) {
            throw invalid("Tautan installer bukan URL yang sah.");
        }
    }

    private static ApiException invalid(String message) {
        return ApiException.badRequest(message).withCode(INVALID_CODE);
    }
}
