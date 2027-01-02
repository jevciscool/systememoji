package ioslook;

/** The decisions, kept free of Android classes. */
final class Rules {
    private Rules() {}

    /**
     * Whether "settings put global policy_control" hides the navigation bar in this app, for example
     * "immersive.full=*" or "immersive.navigation=apps,-com.discord". Read the way Android 10 reads it.
     */
    static boolean policyHidesBar(String value, String app) {
        if (value == null) return false;
        for (String rule : value.split(":")) {
            int eq = rule.indexOf('=');
            String name = eq < 0 ? "" : rule.substring(0, eq);
            if (!name.equals("immersive.full") && !name.equals("immersive.navigation")) continue;
            boolean listed = false;
            boolean excluded = false;
            for (String token : rule.substring(eq + 1).split(",")) {
                token = token.trim();
                if (token.equals("-" + app) || token.equals("-*") || token.equals("-apps")) excluded = true;
                if (token.equals(app) || token.equals("*") || token.equals("apps")) listed = true;
            }
            if (listed && !excluded) return true;
        }
        return false;
    }

    /**
     * New top inset. An iPhone keeps this space for its status bar even when nothing is in it.
     *
     * @param system what Android reports now, 0 while the phone's own status bar is hidden
     * @param wanted the space to keep, or -1 to leave it alone
     */
    static int top(int system, int wanted) {
        return system > 0 ? system : Math.max(system, wanted);
    }

    /**
     * New bottom insets, as {system, stable}, that look like an ordinary phone to Discord.
     *
     * @param system   what Android reports now. A fullscreen window's value leaves the keyboard out.
     * @param stable   the phone's own bar, even while it is hidden
     * @param keyboard how much of the window the keyboard covers, 0 when it is closed
     * @param hidden   whether the phone's own bar is hidden
     * @param fix      whether to count the keyboard
     * @param bar      space for the home bar, or -1 without one
     * @param gap      extra space above the keyboard
     */
    static int[] bottom(int system, int stable, int keyboard, boolean hidden, boolean fix, int bar, int gap) {
        boolean counted = system > stable;
        int under = !hidden ? stable : bar >= 0 ? bar : counted ? 0 : system;
        if (keyboard > 0 && fix) {
            boolean ordinary = !hidden && system >= keyboard;
            int top = Math.max(system, keyboard) + (ordinary ? 0 : gap);
            return new int[] { Math.max(top, under), under };
        }
        if (counted) return new int[] { system, under };
        return new int[] { hidden ? under : system, under };
    }
}
