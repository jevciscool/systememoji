package systememoji;

import java.util.ArrayList;
import java.util.List;

/** Turns Discord's asset names ("emoji-1f468-200d-1f4bb.png") back into emoji text. */
final class EmojiName {
    private static final String PREFIX = "emoji-";
    private static final String SUFFIX = ".png";
    private static final int VS16 = 0xFE0F;
    private static final int KEYCAP = 0x20E3;

    private EmojiName() {}

    static boolean matches(String name) {
        return name != null && name.startsWith(PREFIX) && name.endsWith(SUFFIX)
                && name.length() > PREFIX.length() + SUFFIX.length();
    }

    /** Code points in the asset name, or null when it is not an emoji image. */
    static int[] codePoints(String name) {
        if (!matches(name)) return null;
        String[] parts = name.substring(PREFIX.length(), name.length() - SUFFIX.length()).split("-");
        int[] out = new int[parts.length];
        for (int i = 0; i < parts.length; i++) {
            try {
                out[i] = Integer.parseInt(parts[i], 16);
            } catch (NumberFormatException e) {
                return null;
            }
            if (!Character.isValidCodePoint(out[i])) return null;
        }
        return out;
    }

    /**
     * Spellings to try, best first. The first spelling asks for the colour version of characters that also
     * exist as plain text (a heart, a sun, the digits in keycaps).
     */
    static List<String> spellings(int[] cps) {
        List<String> out = new ArrayList<>();
        if (cps.length == 1) {
            add(out, text(cps) + text(new int[] {VS16}));
        } else if (cps.length == 2 && cps[1] == KEYCAP) {
            add(out, text(new int[] {cps[0], VS16, KEYCAP}));
        }
        add(out, text(cps));
        add(out, withoutVs16(cps));
        return out;
    }

    static String withoutVs16(int[] cps) {
        StringBuilder sb = new StringBuilder();
        for (int cp : cps) if (cp != VS16) sb.appendCodePoint(cp);
        return sb.toString();
    }

    private static String text(int[] cps) {
        return new String(cps, 0, cps.length);
    }

    private static void add(List<String> list, String s) {
        if (!s.isEmpty() && !list.contains(s)) list.add(s);
    }
}
