package id.jakforge.openorchestrator.service;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class LogFieldsTest {

    @Test
    @DisplayName("field REFramework disimpan apa adanya, urutannya tetap, nilai kosong ikut")
    void keepsReframeworkFields() {
        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put("logF_BusinessProcessName", "Framework");
        raw.put("logF_TransactionStatus", "Success");
        raw.put("logF_TransactionField1", "");

        String json = LogFields.toJson(raw);

        assertEquals("{\"logF_BusinessProcessName\":\"Framework\",\"logF_TransactionStatus\":\"Success\","
                + "\"logF_TransactionField1\":\"\"}", json);
        assertEquals(raw, LogFields.fromJson(json));
    }

    @Test
    @DisplayName("bukan objek, nama kosong/terlalu panjang, dan nilai bukan teks dilewati")
    void skipsWhatIsNotAFlatTextObject() {
        assertNull(LogFields.toJson(null));
        assertNull(LogFields.toJson("logF_X=1"));
        assertNull(LogFields.toJson(List.of("a")));
        assertNull(LogFields.toJson(Map.of()));

        Map<String, Object> raw = new LinkedHashMap<>();
        raw.put(" ", "kosong");
        raw.put("x".repeat(LogFields.MAX_NAME_LENGTH + 1), "panjang");
        raw.put("angka", 3);
        raw.put("bersarang", Map.of("a", "b"));
        raw.put(" logF_TransactionID ", "INV-0003");

        assertEquals("{\"logF_TransactionID\":\"INV-0003\"}", LogFields.toJson(raw));
    }

    @Test
    @DisplayName("paling banyak 50 field, nilai dipotong 1 KB dan disensor seperti pesan")
    void limitsAndRedacts() {
        Map<String, Object> raw = new LinkedHashMap<>();
        for (int i = 0; i < LogFields.MAX_FIELDS + 10; i++) raw.put("f" + i, "v");

        assertEquals(LogFields.MAX_FIELDS, LogFields.fromJson(LogFields.toJson(raw)).size());

        Map<String, String> stored = LogFields.fromJson(LogFields.toJson(Map.of(
                "panjang", "é".repeat(2000),
                "kunci", "oo_mk_ABCDEFGHIJKLMNOPQRSTUVWX")));

        assertTrue(stored.get("panjang").getBytes(java.nio.charset.StandardCharsets.UTF_8).length
                <= LogFields.MAX_VALUE_BYTES + " …".getBytes(java.nio.charset.StandardCharsets.UTF_8).length);
        assertTrue(stored.get("panjang").endsWith(" …"));
        assertEquals("[kunci disensor]", stored.get("kunci"));
    }

    @Test
    @DisplayName("ekspor CSV: nama=nilai dipisah titik koma; tanpa field = kosong")
    void textForExport() {
        Map<String, String> fields = new LinkedHashMap<>();
        fields.put("logF_TransactionStatus", "BusinessException");
        fields.put("logF_TransactionID", "INV-0003");

        assertEquals("logF_TransactionStatus=BusinessException; logF_TransactionID=INV-0003", LogFields.toText(fields));
        assertEquals("", LogFields.toText(null));
        assertNull(LogFields.fromJson(null));
    }
}
