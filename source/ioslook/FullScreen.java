package ioslook;

import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.widget.EdgeEffect;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.WeakHashMap;

import de.robv.android.xposed.XC_MethodHook;
import de.robv.android.xposed.XposedBridge;
import io.github.revenge.plugins.PluginBuilder;
import io.github.revenge.plugins.PluginScope;
import kotlin.Unit;
import kotlin.jvm.functions.Function1;

/**
 * Full screen mode (policy_control) marks Discord's window as fullscreen, and Android 10 doesn't shrink fullscreen
 * windows for the keyboard: it slides them up until the text line shows, which hides the header and half the message
 * box. This reports the keyboard, and the home bar's space, the way an ordinary phone reports them.
 */
public final class FullScreen {
    static final String VERSION = "1.3.1";

    static volatile boolean fix;
    static volatile boolean bar;
    static volatile float space = 34;
    static volatile float position = 8;
    static volatile float gap;
    static volatile float top = -1;
    static volatile boolean dark = true;

    private static final Map<View, Screen> SCREENS = new WeakHashMap<>();
    private static final List<XC_MethodHook.Unhook> HOOKS = new ArrayList<>();
    /** Insets handed out last, so that none is changed twice. */
    private static final WindowInsets[] GIVEN = new WindowInsets[4];
    private static int givenAt;
    private static volatile String problem;

    private FullScreen() {}

    /** Entry point: the loader takes the one static method that returns a PluginBuilder. */
    public static PluginBuilder plugin() {
        PluginBuilder builder = new PluginBuilder();
        builder.start(new Lifecycle(true));
        builder.stop(new Lifecycle(false));
        return builder;
    }

    static boolean running() {
        return !HOOKS.isEmpty();
    }

    static synchronized void start(PluginScope scope) {
        try {
            if (Build.VERSION.SDK_INT == 29 && HOOKS.isEmpty()) {
                HOOKS.add(XposedBridge.hookMethod(
                        View.class.getDeclaredMethod("getRootWindowInsets"), new RootInsets()));
                HOOKS.add(XposedBridge.hookMethod(
                        ViewGroup.class.getDeclaredMethod("dispatchApplyWindowInsets", WindowInsets.class), new Dispatch()));
                HOOKS.add(XposedBridge.hookMethod(
                        View.class.getDeclaredMethod("dispatchTouchEvent", MotionEvent.class), new Touch()));
                HOOKS.add(XposedBridge.hookMethod(
                        EdgeEffect.class.getDeclaredMethod("onPull", float.class, float.class), new Edge(true)));
                HOOKS.add(XposedBridge.hookMethod(
                        EdgeEffect.class.getDeclaredMethod("onAbsorb", int.class), new Edge(false)));
            }
        } catch (Throwable t) {
            problem = String.valueOf(t);
        }
        try {
            scope.getBridge().registerMethod("ioslook.set", new Set());
            scope.getBridge().registerMethod("ioslook.photo", new ShowPhoto());
        } catch (Throwable t) {
            problem = String.valueOf(t);
        }
    }

    static synchronized void stop() {
        for (XC_MethodHook.Unhook hook : HOOKS) hook.unhook();
        HOOKS.clear();
        Bounce.on = TopTap.on = ThinBar.on = false;
        onMain(new Each(true));
    }

    private static void onMain(Runnable job) {
        new Handler(Looper.getMainLooper()).post(job);
    }

    private static List<Screen> screens() {
        synchronized (SCREENS) {
            return new ArrayList<>(SCREENS.values());
        }
    }

    private static Screen screen(ViewGroup root) {
        Screen made;
        synchronized (SCREENS) {
            Screen known = SCREENS.get(root);
            if (known != null || Looper.myLooper() != Looper.getMainLooper()) return known;
            made = new Screen(root);
            SCREENS.put(root, made);
        }
        made.attach();
        return made;
    }

    private static boolean given(WindowInsets insets) {
        synchronized (GIVEN) {
            for (WindowInsets one : GIVEN) if (one == insets) return true;
            return false;
        }
    }

    /** The insets to use in this window instead, or the same ones. */
    static WindowInsets change(View root, WindowInsets in, boolean dispatch) {
        if (in == null || !Screen.fits(root) || given(in)) return in;
        try {
            Screen screen = screen((ViewGroup) root);
            if (screen == null) return in;
            WindowInsets out = screen.change((ViewGroup) root, in, dispatch);
            if (out != in) {
                synchronized (GIVEN) {
                    GIVEN[givenAt] = out;
                    givenAt = (givenAt + 1) % GIVEN.length;
                }
            }
            return out;
        } catch (Throwable t) {
            problem = String.valueOf(t);
            return in;
        }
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

    /** What a view asks for directly. */
    private static final class RootInsets extends XC_MethodHook {
        RootInsets() {}

        @Override
        protected void afterHookedMethod(MethodHookParam param) {
            Object in = param.getResult();
            if (!(in instanceof WindowInsets)) return;
            WindowInsets out = change(((View) param.thisObject).getRootView(), (WindowInsets) in, false);
            if (out != in) param.setResult(out);
        }
    }

    /** What Android hands down from the top of a window. */
    private static final class Dispatch extends XC_MethodHook {
        Dispatch() {}

        @Override
        protected void beforeHookedMethod(MethodHookParam param) {
            View view = (View) param.thisObject;
            if (view.getParent() instanceof View) return;
            param.args[0] = change(view, (WindowInsets) param.args[0], true);
        }
    }

    private static boolean onMain() {
        return Looper.myLooper() == Looper.getMainLooper();
    }

    private static boolean bouncing() {
        return Bounce.on && onMain();
    }

    /** Around every view that handles a touch itself. */
    private static final class Touch extends XC_MethodHook {
        Touch() {}

        @Override
        protected void beforeHookedMethod(MethodHookParam param) {
            if (!onMain()) return;
            View view = (View) param.thisObject;
            MotionEvent event = (MotionEvent) param.args[0];
            if (Bounce.on) try {
                Bounce.before(view, event);
            } catch (Throwable t) {
                problem = String.valueOf(t);
            }
            try {
                if (TopTap.on) TopTap.touch(view, event);
                if (Photo.isOpen()) Photo.touch(event);
                if (ThinBar.on && event.getActionMasked() == MotionEvent.ACTION_MOVE) ThinBar.give(view);
            } catch (Throwable t) {
                problem = String.valueOf(t);
            }
        }

        @Override
        protected void afterHookedMethod(MethodHookParam param) {
            if (!bouncing()) return;
            try {
                Bounce.after((View) param.thisObject, (MotionEvent) param.args[0]);
            } catch (Throwable t) {
                problem = String.valueOf(t);
            }
        }
    }

    /** A list pulled past its edge, or one that flew into it. */
    private static final class Edge extends XC_MethodHook {
        private final boolean pull;

        Edge(boolean pull) {
            this.pull = pull;
        }

        @Override
        protected void beforeHookedMethod(MethodHookParam param) {
            if (!bouncing()) return;
            try {
                boolean done = pull ? Bounce.pulled((Float) param.args[0]) : Bounce.absorbed((Integer) param.args[0]);
                if (done) param.setResult(null);
            } catch (Throwable t) {
                problem = String.valueOf(t);
            }
        }
    }

    private static final class Each implements Runnable {
        private final boolean leaving;

        Each(boolean leaving) {
            this.leaving = leaving;
        }

        @Override
        public void run() {
            for (Screen screen : screens()) {
                if (leaving) screen.detach();
                else screen.update();
            }
            if (leaving) Photo.closed();
            if (leaving) synchronized (SCREENS) { SCREENS.clear(); }
            if (!Bounce.on) Bounce.clear();
            if (!TopTap.on) TopTap.stop();
            if (!ThinBar.on) ThinBar.clear();
        }
    }

    /** ioslook.photo(open): a photo finished opening, or is about to close. Without an answer, what was on screen. */
    private static final class ShowPhoto implements Function1<List<?>, Object>, Runnable {
        private final boolean opened;

        ShowPhoto() {
            this(false);
        }

        private ShowPhoto(boolean opened) {
            this.opened = opened;
        }

        @Override
        public Object invoke(List<?> args) {
            if (args != null && !args.isEmpty()) onMain(new ShowPhoto(Boolean.TRUE.equals(args.get(0))));
            return Photo.report;
        }

        @Override
        public void run() {
            try {
                if (opened && running()) Photo.opened(screens());
                else Photo.closed();
            } catch (Throwable t) {
                problem = String.valueOf(t);
            }
        }
    }

    /** ioslook.set(fix, bar, space, position, gap, dark, bounce, top, tap, thin): applies the settings and reports how it is going. */
    private static final class Set implements Function1<List<?>, Object> {
        Set() {}

        @Override
        public Object invoke(List<?> args) {
            if (args != null && args.size() >= 10) {
                fix = Boolean.TRUE.equals(args.get(0));
                bar = Boolean.TRUE.equals(args.get(1));
                space = ((Number) args.get(2)).floatValue();
                position = ((Number) args.get(3)).floatValue();
                gap = ((Number) args.get(4)).floatValue();
                dark = Boolean.TRUE.equals(args.get(5));
                Bounce.on = Boolean.TRUE.equals(args.get(6));
                top = ((Number) args.get(7)).floatValue();
                TopTap.on = Boolean.TRUE.equals(args.get(8));
                ThinBar.on = Boolean.TRUE.equals(args.get(9));
                onMain(new Each(false));
            }
            boolean hidden = false;
            for (Screen screen : screens()) hidden |= screen.barHidden();
            Map<String, Object> status = new HashMap<>();
            status.put("version", VERSION);
            status.put("active", running());
            status.put("hidden", hidden);
            status.put("problem", problem);
            return status;
        }
    }
}
