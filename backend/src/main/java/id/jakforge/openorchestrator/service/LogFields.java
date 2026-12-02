package id.jakforge.openorchestrator.service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import id.jakforge.openorchestrator.common.SecretRedaction;

import java.util.Collections;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.TreeMap;

/**
 * Field log dari robot (V22): {@code fields} di baris POST /api/agent/logs,
 * objek datar nama → teks. Padanan Add/Remove Log Fields; REFramework memakai
 * logF_BusinessProcessName, logF_TransactionStatus, logF_TransactionID, dst.
 *
 * <p>Robot tidak membatasi jumlah dan panjangnya, jadi batasnya di sini.
 * Nilainya disensor seperti pesan: field yang diisi dari variabel workflow
 * bisa saja membawa sandi.
 */
final class LogFields {

    static final int MAX_FIELDS = 50;
    static final int MAX_NAME_LENGTH = 100;
    static final int MAX_VALUE_BYTES = 1024;

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<LinkedHashMap<String, Object>> MAP = new TypeReference<>() {
    };

    /** Menurut nama tanpa membedakan huruf besar; "Id" dan "ID" tetap dua field. */
    private static final Comparator<String> BY_NAME =
            String.CASE_INSENSITIVE_ORDER.thenComparing(Comparator.naturalOrder());

    private LogFields() {
    }

    /**
     * Dari kiriman robot ke teks JSON untuk kolom {@code logs.fields}.
     *
     * <p>Yang bukan objek, nama kosong atau terlalu panjang, dan nilai yang
     * bukan teks dilewati; field ke-51 dan seterusnya dibuang.
     *
     * @return null kalau tidak ada field yang tersisa
     */
    static String toJson(Object raw) {
        if (!(raw instanceof Map<?, ?> map)) return null;

        Map<String, String> fields = new LinkedHashMap<>();

        for (Map.Entry<?, ?> entry : map.entrySet()) {
            if (fields.size() == MAX_FIELDS) break;
            if (!(entry.getKey() instanceof String key) || !(entry.getValue() instanceof String value)) continue;

            String name = key.strip();
            if (name.isEmpty() || name.length() > MAX_NAME_LENGTH) continue;

            fields.put(name, AgentService.truncateBytes(SecretRedaction.redact(value), MAX_VALUE_BYTES));
        }

        if (fields.isEmpty()) return null;

        try {
            return JSON.writeValueAsString(fields);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /**
     * Dari kolom {@code logs.fields} (dibaca sebagai teks) ke objek; null tetap null.
     *
     * <p>JSONB tidak menyimpan urutan kiriman robot (kunci diurutkan menurut
     * panjangnya), jadi yang dikirim ke dasbor diurutkan menurut nama — tetap
     * sama di setiap baris.
     */
    static Map<String, String> fromJson(Object json) {
        if (json == null) return null;

        try {
            Map<String, Object> raw = JSON.readValue(json.toString(), MAP);
            Map<String, String> result = new TreeMap<>(BY_NAME);
            raw.forEach((name, value) -> result.put(name, value == null ? "" : value.toString()));
            return Collections.unmodifiableMap(result);
        } catch (JsonProcessingException e) {
            return null;
        }
    }

    /** Untuk ekspor CSV: "nama=nilai; nama=nilai". */
    static String toText(Map<String, String> fields) {
        if (fields == null || fields.isEmpty()) return "";

        StringBuilder text = new StringBuilder();
        fields.forEach((name, value) -> {
            if (!text.isEmpty()) text.append("; ");
            text.append(name).append('=').append(value);
        });

        return text.toString();
    }
}
