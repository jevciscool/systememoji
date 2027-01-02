package discordboost;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.Application;
import android.os.Build;
import android.os.Process;
import android.os.SystemClock;

import java.lang.ref.WeakReference;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import io.github.revenge.plugins.PluginBuilder;
import io.github.revenge.plugins.PluginScope;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;

public final class Boost {
    static final String VERSION = "1.0.0";

    private static final Frames FRAMES = new Frames();
    private static volatile WeakReference<Activity> activity = new WeakReference<>(null);
    private static volatile boolean opened;
    private static volatile String problem;
    private static boolean shown;
    private static XC_MethodHook.Unhook resume;
    private static Compiler compiler;

    private Boost() {}

    /** Entry point: the loader takes the one static method that returns a PluginBuilder. */
    public static PluginBuilder plugin() {
        PluginBuilder builder = new PluginBuilder();
        builder.start(new Lifecycle(true));
        builder.stop(new Lifecycle(false));
        return builder;
    }

    static synchronized void start(PluginScope scope) {
        try {
            /* A start counts only when a person opened Discord, not when a notification woke it up. */
            ActivityManager.RunningAppProcessInfo me = new ActivityManager.RunningAppProcessInfo();
            ActivityManager.getMyMemoryState(me);
            opened = me.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND;
            if (resume == null) resume = XposedBridge.hookMethod(Activity.class.getDeclaredMethod("onResume"), new Resumed());
        } catch (Throwable t) {
            problem = String.valueOf(t);
        }
        scope.getBridge().registerMethod("discordboost.run", new Run());
    }

    static synchronized void stop() {
        if (resume != null) resume.unhook();
        resume = null;
    }

    private static synchronized Compiler compiler() throws Exception {
        if (compiler == null) {
            Application app = (Application) Class.forName("android.app.ActivityThread")
                    .getMethod("currentApplication").invoke(null);
            if (app == null) throw new IllegalStateException("Discord is still starting");
            compiler = new Compiler(app);
        }
        return compiler;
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

    private static final class Resumed extends XC_MethodHook {
        Resumed() {}

        @Override
        protected void afterHookedMethod(MethodHookParam param) {
            activity = new WeakReference<>((Activity) param.thisObject);
            if (!shown) {
                shown = true;
                opened |= SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime() < 6000;
            }
        }
    }

    /** discordboost.run(what): does it, and always answers with how things stand. */
    private static final class Run implements Function1<List<?>, Object> {
        Run() {}

        @Override
        public Object invoke(List<?> args) {
            String what = args == null || args.isEmpty() ? "" : String.valueOf(args.get(0));
            Map<String, Object> out = new HashMap<>();
            out.put("version", VERSION);
            out.put("android", Build.VERSION.SDK_INT);
            out.put("phone", Build.MANUFACTURER + " " + Build.MODEL);
            out.put("opened", opened);
            out.put("age", (double) (SystemClock.elapsedRealtime() - Process.getStartElapsedRealtime()));
            try {
                Compiler c = compiler();
                if (what.equals("compile")) c.start();
                if (what.equals("undo")) c.undo();
                if (what.equals("watch")) FRAMES.start(activity.get());
                if (what.equals("result")) FRAMES.stop(out);
                c.describe(out);
            } catch (Throwable t) {
                problem = String.valueOf(t);
            }
            out.put("problem", problem);
            return out;
        }
    }
}
