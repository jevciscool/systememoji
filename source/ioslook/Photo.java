package ioslook;

import android.graphics.Rect;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.ViewParent;
import android.view.WindowInsets;
import android.view.WindowManager;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * Keeps the chat from showing through or over an open photo. On an iPhone the photo covers the whole screen, status bar
 * and home bar space included.
 *
 * The screens under the photo turn invisible once it has opened, and come back the moment it is dragged or closed. They
 * also come back if the photo goes away in any other way. Main thread only.
 */
final class Photo implements View.OnAttachStateChangeListener, Runnable {
    /** The plugin puts this name on the photo viewer. */
    static final String NAME = "ios-look-photo";
    static volatile String report;

    private static final int SETTLE = 700;
    private static Photo open;

    private final WeakReference<View> photo;
    private final List<WeakReference<View>> hidden = new ArrayList<>();
    private boolean held;
    private long since;
    private float x, y;

    private Photo(View view) {
        photo = new WeakReference<>(view);
    }

    static boolean isOpen() {
        return open != null;
    }

    static void opened(List<Screen> screens) {
        for (Screen screen : screens) {
            ViewGroup root = screen.view();
            View view = root == null ? null : root.findViewWithTag(NAME);
            if (view == null || !view.isAttachedToWindow()) continue;
            if (open != null && open.photo.get() == view) return;
            closed();
            report = describe(root, view);
            open = new Photo(view);
            view.addOnAttachStateChangeListener(open);
            open.hide();
            return;
        }
    }

    static void closed() {
        Photo last = open;
        open = null;
        if (last == null) return;
        last.show();
        View view = last.photo.get();
        if (view == null) return;
        view.removeCallbacks(last);
        view.removeOnAttachStateChangeListener(last);
    }

    /** Whole screens stacked under the one with the photo. Screens of one stack are all of the same kind. */
    private void hide() {
        View view = photo.get();
        if (view == null) return;
        show();
        View root = view.getRootView();
        View child = view;
        for (ViewParent p = view.getParent(); p instanceof ViewGroup; p = p.getParent()) {
            ViewGroup parent = (ViewGroup) p;
            for (int i = 0; i < parent.getChildCount(); i++) {
                View under = parent.getChildAt(i);
                if (under == child) break;
                if (under == null || under.getClass() != child.getClass() || child.getClass() == view.getClass()) continue;
                if (under.getAlpha() != 1 || !whole(under, root) || !whole(child, root)) continue;
                under.setAlpha(0);
                hidden.add(new WeakReference<>(under));
            }
            child = parent;
        }
        root.invalidate();
    }

    private void show() {
        for (WeakReference<View> one : hidden) {
            View view = one.get();
            if (view != null) view.setAlpha(1);
        }
        hidden.clear();
    }

    private static boolean whole(View view, View root) {
        return view.getWidth() >= root.getWidth() && view.getHeight() >= root.getHeight() * 0.8f;
    }

    /** Dragging a photo away shows what is behind it. */
    static void touch(MotionEvent event) {
        Photo now = open;
        if (now == null) return;
        View view = now.photo.get();
        if (view == null) {
            closed();
            return;
        }
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            now.held = true;
            now.x = event.getRawX();
            now.y = event.getRawY();
        } else if (action == MotionEvent.ACTION_MOVE && now.held && !now.hidden.isEmpty()) {
            float down = Math.abs(event.getRawY() - now.y);
            int slop = ViewConfiguration.get(view.getContext()).getScaledTouchSlop();
            if (down > slop && down > Math.abs(event.getRawX() - now.x)) now.show();
        } else if (action == MotionEvent.ACTION_POINTER_DOWN) {
            now.held = false;
        } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
            now.held = false;
            if (!now.hidden.isEmpty()) return;
            now.since = SystemClock.uptimeMillis();
            view.removeCallbacks(now);
            view.postDelayed(now, SETTLE);
        }
    }

    /** The photo was let go and is still there. */
    @Override
    public void run() {
        if (open == this && !held && hidden.isEmpty() && SystemClock.uptimeMillis() - since >= SETTLE) hide();
    }

    @Override
    public void onViewAttachedToWindow(View view) {}

    @Override
    public void onViewDetachedFromWindow(View view) {
        if (open == this) closed();
        else show();
    }

    /* ---------- what Android has on screen, for when it still looks wrong ---------- */

    /** Kinds and sizes of the big views only, no text or pictures. */
    private static String describe(ViewGroup root, View photo) {
        StringBuilder out = new StringBuilder();
        try {
            WindowManager.LayoutParams lp = (WindowManager.LayoutParams) root.getLayoutParams();
            WindowInsets in = root.getRootWindowInsets();
            out.append(String.format(Locale.US, "%s window %dx%d flags %x ui %x", FullScreen.VERSION, root.getWidth(), root.getHeight(),
                    lp.flags, root.getWindowSystemUiVisibility()));
            if (in != null) out.append(" insets ").append(in.getSystemWindowInsetTop()).append('/').append(in.getSystemWindowInsetBottom())
                    .append(" stable ").append(in.getStableInsetTop()).append('/').append(in.getStableInsetBottom());
            line(out, root, photo, root, 0);
        } catch (Throwable t) {
            out.append("\n").append(t);
        }
        return out.length() > 9000 ? out.substring(0, 9000) : out.toString();
    }

    private static void line(StringBuilder out, View view, View photo, View root, int depth) {
        if (out.length() > 9000 || view == null || view.getWidth() < root.getWidth() / 2) return;
        int[] at = new int[2];
        view.getLocationInWindow(at);
        out.append('\n').append(depth).append(' ').append(view.getClass().getSimpleName()).append(' ')
                .append(at[0]).append(',').append(at[1]).append(' ').append(view.getWidth()).append('x').append(view.getHeight());
        if (view == photo) out.append(" PHOTO");
        if (view.getVisibility() != View.VISIBLE) out.append(" gone");
        if (view.getAlpha() != 1) out.append(" alpha ").append(view.getAlpha());
        if (view.getBackground() != null) out.append(" bg");
        if (view.getZ() != 0) out.append(" z ").append(view.getZ());
        Rect clip = view.getClipBounds();
        if (clip != null) out.append(" clip ").append(clip.toShortString());
        if (view.getVisibility() != View.VISIBLE || !(view instanceof ViewGroup)) return;
        ViewGroup group = (ViewGroup) view;
        for (int i = 0; i < group.getChildCount(); i++) line(out, group.getChildAt(i), photo, root, depth + 1);
    }
}
