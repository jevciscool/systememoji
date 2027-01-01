package systememoji;

import android.content.res.AssetManager;

import java.io.ByteArrayInputStream;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import io.github.revenge.plugins.PluginBuilder;
import io.github.revenge.plugins.PluginScope;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;

/**
 * Every default emoji image in Discord, on every screen, is opened as the app asset "emoji-<code points>.png".
 * This answers those opens with the same emoji drawn by the phone.
 */
public final class SystemEmoji {
    static final String VERSION = "1.0.0";

    private static final Glyphs GLYPHS = new Glyphs();
    private static volatile boolean enabled = true;
    private static volatile int swapped;
    private static volatile int kept;
    private static volatile String problem;
    private static XC_MethodHook.Unhook unhook;

    private SystemEmoji() {}

    /** Entry point: the loader takes the one static method that returns a PluginBuilder. */
    public static PluginBuilder plugin() {
        PluginBuilder builder = new PluginBuilder();
        builder.start(new Lifecycle(true));
        builder.stop(new Lifecycle(false));
        return builder;
    }

    private static synchronized void start(PluginScope scope) {
        try {
            if (unhook == null) {
                unhook = XposedBridge.hookMethod(
                        AssetManager.class.getDeclaredMethod("open", String.class, int.class), new OpenHook());
            }
        } catch (Throwable t) {
            problem = String.valueOf(t);
        }

        try {
            scope.getBridge().registerMethod("systememoji.status", new Status());
        } catch (Throwable t) {
            problem = String.valueOf(t);
        }
    }

    private static synchronized void stop() {
        if (unhook != null) unhook.unhook();
        unhook = null;
    }

    private static final class Lifecycle implements Function1<PluginScope, Unit> {
        private final boolean starting;

        Lifecycle(boolean starting) {
            this.starting = starting;
        }

        @Override
        public Unit invoke(PluginScope scope) {
            if (starting) start(scope);
            else stop();
            return Unit.INSTANCE;
        }
    }

    /** systememoji.status(on?: boolean): turns swapping on or off for this session and reports how it is going. */
    private static final class Status implements Function1<List<?>, Object> {
        Status() {}

        @Override
        public Object invoke(List<?> args) {
            if (args != null && !args.isEmpty() && args.get(0) instanceof Boolean) enabled = (Boolean) args.get(0);
            Map<String, Object> status = new HashMap<>();
            status.put("version", VERSION);
            status.put("active", unhook != null);
            status.put("swapped", swapped);
            status.put("kept", kept);
            status.put("problem", problem);
            return status;
        }
    }

    private static final class OpenHook extends XC_MethodHook {
        OpenHook() {}

        @Override
        protected void beforeHookedMethod(MethodHookParam param) {
            if (!enabled) return;
            Object name = param.args[0];
            if (!(name instanceof String) || !EmojiName.matches((String) name)) return;
            try {
                byte[] png = GLYPHS.png((String) name);
                if (png == null) {
                    kept++;
                } else {
                    swapped++;
                    param.setResult(new ByteArrayInputStream(png));
                }
            } catch (Throwable t) {
                // Discord's own image loads instead.
                problem = String.valueOf(t);
            }
        }
    }
}
