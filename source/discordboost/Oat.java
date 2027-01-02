package discordboost;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Reads how Android compiled a file. The answer sits in plain text near the start of the .odex. */
final class Oat {
    private static final byte[] KEY = "\0compiler-filter\0".getBytes(StandardCharsets.US_ASCII);

    private Oat() {}

    /** "speed" means everything is compiled. Null when there is no such file or it can't be read. */
    static String filter(File odex) {
        if (odex == null || !odex.isFile()) return null;
        byte[] head = new byte[256 * 1024];
        int size = 0;
        try (InputStream in = new FileInputStream(odex)) {
            int n;
            while (size < head.length && (n = in.read(head, size, head.length - size)) > 0) size += n;
        } catch (IOException e) {
            return null;
        }
        next:
        for (int i = 0; i + KEY.length < size; i++) {
            for (int k = 0; k < KEY.length; k++) if (head[i + k] != KEY[k]) continue next;
            int from = i + KEY.length;
            int to = from;
            while (to < size && to - from < 40 && head[to] != 0) to++;
            return new String(head, from, to - from, StandardCharsets.US_ASCII);
        }
        return null;
    }

    /** Where Android puts compiled code: next to the apk, in oat/arm64 or oat/arm. */
    static File odex(File apk, boolean wide) {
        String name = apk.getName();
        int dot = name.lastIndexOf('.');
        if (dot > 0) name = name.substring(0, dot);
        File oat = new File(apk.getParentFile(), "oat");
        for (String isa : wide ? new String[] { "arm64", "x86_64" } : new String[] { "arm", "x86" }) {
            File odex = new File(oat, isa + "/" + name + ".odex");
            if (odex.isFile()) return odex;
        }
        return null;
    }

    /** Whether this process is running machine code from the file, going by /proc/self/maps. */
    static boolean runs(Iterable<String> maps, String odex) {
        for (String line : maps) {
            int space = line.indexOf(' ');
            if (space > 0 && line.endsWith(odex) && line.startsWith("x", space + 3)) return true;
        }
        return false;
    }
}
