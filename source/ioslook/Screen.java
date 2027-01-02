package ioslook;

import android.graphics.Insets;
import android.graphics.Point;
import android.graphics.Rect;
import android.provider.Settings;
import android.view.Display;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewTreeObserver;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.widget.FrameLayout;

import java.lang.ref.WeakReference;

/** One full-size Discord window. Everything here except change() runs on the main thread. */
final class Screen implements ViewTreeObserver.OnGlobalLayoutListener, ViewTreeObserver.OnPreDrawListener, Runnable {
    /** Frames that may be held back while Discord moves its message box above the keyboard. */
    private static final int HOLD = 6;

    private final WeakReference<ViewGroup> root;
    private WeakReference<HomeBar> bar = new WeakReference<>(null);
    private volatile boolean hidden;
    private volatile int keyboard;
    private int hold;

    Screen(ViewGroup view) {
        root = new WeakReference<>(view);
        hidden = policy(view);
    }

    /** Only windows that fill the screen. Small dialogs and popups place themselves. */
    static boolean fits(View view) {
        if (!(view instanceof FrameLayout) || !(view.getLayoutParams() instanceof WindowManager.LayoutParams)) return false;
        WindowManager.LayoutParams lp = (WindowManager.LayoutParams) view.getLayoutParams();
        return (lp.type == WindowManager.LayoutParams.TYPE_BASE_APPLICATION || lp.type == WindowManager.LayoutParams.TYPE_APPLICATION)
                && lp.width == ViewGroup.LayoutParams.MATCH_PARENT && lp.height == ViewGroup.LayoutParams.MATCH_PARENT;
    }

    void attach() {
        ViewGroup view = root.get();
        if (view == null) return;
        view.getViewTreeObserver().addOnGlobalLayoutListener(this);
        view.getViewTreeObserver().addOnPreDrawListener(this);
        view.post(this);
    }

    void detach() {
        ViewGroup view = root.get();
        if (view == null) return;
        view.getViewTreeObserver().removeOnGlobalLayoutListener(this);
        view.getViewTreeObserver().removeOnPreDrawListener(this);
        HomeBar old = bar.get();
        if (old != null) view.removeView(old);
        view.requestApplyInsets();
    }

    /** After a settings change. */
    void update() {
        ViewGroup view = root.get();
        if (view == null) return;
        view.requestApplyInsets();
        run();
    }

    ViewGroup view() {
        return root.get();
    }

    boolean barHidden() {
        return hidden;
    }

    private static boolean policy(View view) {
        try {
            return Rules.policyHidesBar(
                    Settings.Global.getString(view.getContext().getContentResolver(), "policy_control"),
                    view.getContext().getPackageName());
        } catch (Throwable t) {
            return false;
        }
    }

    /** Discord hid the bar by itself, as it does for videos. */
    private static boolean immersed(View view) {
        return (view.getWindowSystemUiVisibility() & View.SYSTEM_UI_FLAG_HIDE_NAVIGATION) != 0;
    }

    /** Discord hid the status bar by itself. */
    private static boolean covered(View view) {
        return (view.getWindowSystemUiVisibility() & View.SYSTEM_UI_FLAG_FULLSCREEN) != 0
                || (((WindowManager.LayoutParams) view.getLayoutParams()).flags & WindowManager.LayoutParams.FLAG_FULLSCREEN) != 0;
    }

    /** False in split screen. */
    static boolean covers(View view) {
        if (view.getHeight() == 0) return true;
        Display display = view.getDisplay();
        if (display == null) return true;
        Point size = new Point();
        display.getRealSize(size);
        return view.getHeight() >= size.y;
    }

    static int px(View view, float dp) {
        return Math.round(dp * view.getResources().getDisplayMetrics().density);
    }

    private static boolean wide(View view) {
        android.util.DisplayMetrics m = view.getResources().getDisplayMetrics();
        return m.widthPixels > m.heightPixels;
    }

    WindowInsets change(ViewGroup view, WindowInsets in, boolean dispatch) {
        if (immersed(view) || !covers(view)) return in;
        int system = in.getSystemWindowInsetBottom();
        int stable = in.getStableInsetBottom();
        if (dispatch && system <= stable) {
            boolean now = system == 0 || policy(view);
            if (now != hidden) {
                hidden = now;
                view.post(this);
            }
        }

        if (!FullScreen.fix && !FullScreen.bar && FullScreen.top < 0) return in;

        /* An iPhone keeps 34 points free upright and 21 on its side. */
        int space = !FullScreen.bar ? -1 : px(view, wide(view) ? FullScreen.space * 21f / 34f : FullScreen.space);
        int softInput = ((WindowManager.LayoutParams) view.getLayoutParams()).softInputMode
                & WindowManager.LayoutParams.SOFT_INPUT_MASK_ADJUST;
        boolean resizes = softInput != WindowManager.LayoutParams.SOFT_INPUT_ADJUST_PAN
                && softInput != WindowManager.LayoutParams.SOFT_INPUT_ADJUST_NOTHING;
        int[] next = !FullScreen.fix && !FullScreen.bar ? new int[] { system, stable }
                : Rules.bottom(system, stable, keyboard, hidden, FullScreen.fix && resizes, space, px(view, FullScreen.gap));

        Insets s = in.getSystemWindowInsets();
        Insets t = in.getStableInsets();
        /* On its side an iPhone hides its status bar and needs no space for it. */
        boolean keep = FullScreen.top >= 0 && !wide(view);
        int always = keep && s.top == 0 ? px(view, FullScreen.top) : t.top;
        /* Discord hides the status bar for a tapped photo. The second value must not move then, as on any other phone. */
        int above = keep && !covered(view) ? Rules.top(s.top, px(view, FullScreen.top)) : s.top;
        if (always == 0) always = t.top;
        if (next[0] == system && next[1] == stable && above == s.top && always == t.top) return in;

        return new WindowInsets.Builder(in)
                .setSystemWindowInsets(Insets.of(s.left, above, s.right, next[0]))
                .setStableInsets(Insets.of(t.left, always, t.right, next[1]))
                .build();
    }

    @Override
    public void onGlobalLayout() {
        ViewGroup view = root.get();
        if (view == null) return;
        int covered = 0;
        if (covers(view)) {
            Rect visible = new Rect();
            view.getWindowVisibleDisplayFrame(visible);
            covered = view.getHeight() - visible.bottom;
            if (covered < px(view, 80)) covered = 0;
        }
        if (covered == keyboard) return;
        keyboard = covered;
        if (!FullScreen.fix) return;
        hold = HOLD;
        view.requestApplyInsets();
    }

    /**
     * Android slides a fullscreen window up as soon as it draws with the text field behind the keyboard.
     * Drawing waits a moment instead, until Discord has made room.
     */
    @Override
    public boolean onPreDraw() {
        if (hold == 0) return true;
        ViewGroup view = root.get();
        boolean first = hold-- == HOLD;
        if (view == null) return true;
        if (first) return false;
        View focus = keyboard == 0 ? null : view.findFocus();
        if (focus != null) {
            int[] at = new int[2];
            focus.getLocationInWindow(at);
            if (at[1] + focus.getHeight() > view.getHeight() - keyboard) return false;
        }
        hold = 0;
        return true;
    }

    /** Adds, moves or removes the home bar. */
    @Override
    public void run() {
        ViewGroup view = root.get();
        if (view == null) return;
        HomeBar old = bar.get();
        if (!FullScreen.bar || !hidden || immersed(view) || !FullScreen.running()) {
            if (old != null) {
                view.removeView(old);
                bar = new WeakReference<>(null);
            }
            return;
        }

        /* 134 by 5 points on a 375 point wide iPhone. */
        android.util.DisplayMetrics m = view.getResources().getDisplayMetrics();
        int width = Math.round(Math.min(m.widthPixels, m.heightPixels) * (wide(view) ? 209f : 134f) / 375f);
        int height = px(view, 5);
        int bottom = px(view, FullScreen.position);

        HomeBar next = old != null ? old : new HomeBar(view.getContext());
        next.color(FullScreen.dark);
        FrameLayout.LayoutParams lp = old == null ? null : (FrameLayout.LayoutParams) old.getLayoutParams();
        if (lp != null && lp.width == width && lp.height == height && lp.bottomMargin == bottom) return;
        lp = new FrameLayout.LayoutParams(width, height, Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL);
        lp.bottomMargin = bottom;
        if (old != null) {
            old.setLayoutParams(lp);
        } else {
            view.addView(next, lp);
            bar = new WeakReference<>(next);
        }
    }
}
