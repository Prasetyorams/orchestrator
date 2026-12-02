package id.jakforge.openorchestrator.service;

import javax.xml.stream.XMLStreamConstants;
import javax.xml.stream.XMLStreamException;
import javax.xml.stream.XMLStreamReader;
import java.io.IOException;
import java.io.InputStream;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.zip.ZipEntry;

/**
 * Argumen workflow titik masuk sebuah paket proses (V27): {@code x:Members} /
 * {@code x:Property} di XAML-nya, mis. {@code Name="in_Tanggal"
 * Type="InArgument(x:String)"}. Dipakai untuk memeriksa {@code inputArguments}
 * dari aplikasi eksternal sebelum job dibuat.
 */
final class ProcessArguments {

    private static final String XAML_NAMESPACE = "http://schemas.microsoft.com/winfx/2006/xaml";

    /** @param direction In, InOut, atau Out; @param type tipe di dalam kurung, mis. x:String */
    record Argument(String name, String direction, String type) {
    }

    private ProcessArguments() {
    }

    /** Argumen titik masuk; null kalau isi paketnya tidak bisa dibaca (pemeriksaan dilewati). */
    static List<Argument> read(byte[] packageContent, String entryPoint) {
        if (packageContent == null || entryPoint == null) return null;

        try {
            return PackageInspector.withZip(packageContent, entryPoint, zip -> {
                String wanted = entryPoint.replace('\\', '/').toLowerCase(Locale.ROOT);
                ZipEntry entry = null;

                for (Map.Entry<String, ZipEntry> e : PackageInspector.readEntries(zip, entryPoint).entrySet()) {
                    String path = PackageInspector.unescapePart(e.getKey()).toLowerCase(Locale.ROOT);
                    if (path.equals(wanted) || path.endsWith("/" + wanted)) {
                        entry = e.getValue();
                        break;
                    }
                }
                if (entry == null) return null;

                try (InputStream in = zip.getInputStream(entry)) {
                    return parse(in);
                }
            });
        } catch (RuntimeException e) {
            return null;
        }
    }

    static List<Argument> parse(InputStream xaml) throws IOException {
        List<Argument> arguments = new ArrayList<>();

        try {
            XMLStreamReader reader = PackageInspector.xmlFactory().createXMLStreamReader(xaml);
            while (reader.hasNext()) {
                if (reader.next() != XMLStreamConstants.START_ELEMENT) continue;
                if (!"Property".equals(reader.getLocalName()) || !XAML_NAMESPACE.equals(reader.getNamespaceURI())) {
                    continue;
                }

                String name = reader.getAttributeValue(null, "Name");
                String type = reader.getAttributeValue(null, "Type");
                if (name == null || type == null) continue;

                int open = type.indexOf('(');
                String kind = open < 0 ? type : type.substring(0, open);
                String inner = open < 0 || !type.endsWith(")") ? "" : type.substring(open + 1, type.length() - 1);
                String direction = switch (kind) {
                    case "InArgument" -> "In";
                    case "InOutArgument" -> "InOut";
                    case "OutArgument" -> "Out";
                    default -> null;
                };
                if (direction != null) arguments.add(new Argument(name, direction, inner));
            }
        } catch (XMLStreamException e) {
            throw new IOException(e);
        }

        return arguments;
    }

    /** Masalah pada {@code input} menurut argumen proses; kosong kalau sesuai. */
    static List<String> validate(List<Argument> schema, Map<String, Object> input) {
        List<String> problems = new ArrayList<>();

        for (Map.Entry<String, Object> entry : input.entrySet()) {
            Argument argument = schema.stream().filter(a -> a.name().equals(entry.getKey())).findFirst().orElse(null);

            if (argument == null) {
                problems.add("Argumen '" + entry.getKey() + "' tidak ada di proses ini.");
            } else if ("Out".equals(argument.direction())) {
                problems.add("Argumen '" + entry.getKey() + "' adalah argumen keluaran (Out), tidak bisa diisi.");
            } else if (entry.getValue() != null && !fits(argument.type(), entry.getValue())) {
                problems.add("Argumen '" + entry.getKey() + "' harus bertipe " + argument.type() + ".");
            }
        }

        return problems;
    }

    /** Tipe sederhana diperiksa; tipe lain (larik, DataTable, objek) dibiarkan ke executor. */
    static boolean fits(String type, Object value) {
        String simple = type.substring(type.indexOf(':') + 1);

        return switch (simple) {
            case "String" -> value instanceof String;
            case "Boolean" -> value instanceof Boolean;
            case "Int16", "Int32", "Int64", "Byte" -> value instanceof Number n && n.doubleValue() == Math.rint(n.doubleValue());
            case "Double", "Single", "Decimal" -> value instanceof Number;
            case "DateTime" -> value instanceof String text && isDate(text);
            default -> true;
        };
    }

    private static boolean isDate(String text) {
        try {
            LocalDate.parse(text);
            return true;
        } catch (DateTimeParseException e) {
            try {
                OffsetDateTime.parse(text);
                return true;
            } catch (DateTimeParseException again) {
                try {
                    java.time.LocalDateTime.parse(text);
                    return true;
                } catch (DateTimeParseException last) {
                    return false;
                }
            }
        }
    }
}
