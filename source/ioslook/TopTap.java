package ioslook;

import android.graphics.Rect;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewConfiguration;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.animation.AnimationUtils;
import android.widget.ScrollView;

import java.lang.ref.WeakReference;
import java.lang.reflect.Method;

/**
 * A tap on the strip where an iPhone has its status bar scrolls the list under it to the top.
 *
 * While the phone's own status bar is showing, Android keeps those taps to itself, so this only ever happens in full
 * screen mode. All of this runs on the main thread.
 */
final class TopTap implements Runnable {
    static volatile boolean on;

    private static final int TAP = 300;
    private static final int LENGTH = 400;
    private static final int LONGEST = 1500;
    /** The strip when Discord leaves no space at the top. Thinner than that, so header buttons keep working. */
    private static final int THIN = 14;

    private static boolean sending;
    private static boolean waiting;
    private static long since;
    private static float x, y;
    private static TopTap scrolling;

    private final WeakReference<View> owner;
    private long started;
    private int before = -1;
    private float done;

    private TopTap(View list) {
        owner = new WeakReference<>(list);
    }

    /* ---------- the tap ---------- */

    /** Every touch, once for each view it is offered to. */
    static void touch(View view, MotionEvent event) {
        if (sending) return;
        int action = event.getActionMasked();
        if (action == MotionEvent.ACTION_DOWN) {
            if (waiting && event.getEventTime() == since) return;
            scrolling = null;
            waiting = true;
            since = event.getEventTime();
            x = event.getRawX();
            y = event.getRawY();
            return;
        }
        if (!waiting) return;
        int slop = ViewConfiguration.get(view.getContext()).getScaledTouchSlop();
        boolean near = Math.abs(event.getRawX() - x) <= slop && Math.abs(event.getRawY() - y) <= slop;
        if (action == MotionEvent.ACTION_MOVE && near) return;
        waiting = false;
        if (action == MotionEvent.ACTION_UP && near && event.getEventTime() - since <= TAP) tapped(view.getRootView());
    }

    static void stop() {
        waiting = false;
        scrolling = null;
    }

    private static void tapped(View root) {
        if (!Screen.fits(root) || !Screen.covers(root)) return;
        WindowInsets insets = root.getRootWindowInsets();
        int strip = Math.max(insets == null ? 0 : insets.getSystemWindowInsetTop(), Screen.px(root, THIN));
        if (y >= strip) return;
        View list = find(root, strip);
        if (list == null) return;
        scrolling = new TopTap(list);
        list.postOnAnimation(scrolling);
    }

    /* ---------- which list ---------- */

    /** The list closest to the top, if it isn't at its own top yet. Right of the middle, so channels win over servers. */
    private static View find(View root, int strip) {
        int step = Screen.px(root, 24);
        for (int across : new int[] { root.getWidth() * 3 / 5, (int) x }) {
            for (int down = strip + step / 2; down < root.getHeight(); down += step) {
                View hit = under(root, root, across, down);
                if (hit == null || hit == root) continue;
                return hit.canScrollVertically(toTop(hit)) ? hit : null;
            }
        }
        return null;
    }

    /** The innermost list at a point, or the root when something solid hides what is behind it there. */
    private static View under(View root, View view, int across, int down) {
        if (view.getVisibility() != View.VISIBLE || view.getAlpha() == 0) return null;
        Rect seen = new Rect();
        if (view != root && (!view.getGlobalVisibleRect(seen) || !seen.contains(across, down))) return null;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = group.getChildCount() - 1; i >= 0; i--) {
                View child = group.getChildAt(i);
                View hit = child == null ? null : under(root, child, across, down);
                if (hit != null) return hit;
            }
        }
        if (view == root) return null;
        if (view.canScrollVertically(1) || view.canScrollVertically(-1)) return view;
        boolean whole = view.getWidth() >= root.getWidth() && view.getHeight() >= root.getHeight();
        return whole && view.getBackground() != null ? root : null;
    }

    /* ---------- scrolling ---------- */

    /** Lists that start at the bottom are drawn upside down by React, so their top is at the other end. */
    private static int toTop(View list) {
        return -Bounce.facing(list, true, true);
    }

    private static int measure(View list, String what) throws Exception {
        Method method = View.class.getDeclaredMethod("computeVerticalScroll" + what);
        method.setAccessible(true);
        return (Integer) method.invoke(list);
    }

    /** How far the top is. Some lists only estimate this. */
    private static int left(View list, int toTop) {
        try {
            int offset = measure(list, "Offset");
            int left = toTop < 0 ? offset : measure(list, "Range") - measure(list, "Extent") - offset;
            return left > 0 ? left : list.getHeight();
        } catch (Exception e) {
            return list.getHeight();
        }
    }

    /** A list that is still gliding would glide on, so it gets a finger for a moment. */
    private static void halt(View list) {
        long now = SystemClock.uptimeMillis();
        MotionEvent event = MotionEvent.obtain(now, now, MotionEvent.ACTION_DOWN, list.getWidth() / 2f, list.getHeight() / 2f, 0);
        sending = true;
        try {
            list.dispatchTouchEvent(event);
            event.setAction(MotionEvent.ACTION_CANCEL);
            list.dispatchTouchEvent(event);
        } finally {
            sending = false;
            event.recycle();
        }
    }

    @Override
    public void run() {
        View list = owner.get();
        if (scrolling != this) return;
        if (list == null || !list.isAttachedToWindow()) {
            scrolling = null;
            return;
        }
        int toTop = toTop(list);
        int left = left(list, toTop);
        long now = AnimationUtils.currentAnimationTimeMillis();
        if (started == 0) {
            if (before < 0) {
                before = left;
                list.postOnAnimation(this);
                return;
            }
            if (before != left) halt(list);
            started = now - 16;
        }

        float time = Math.min(1, (now - started) / (float) LENGTH);
        float next = time * time * (3 - 2 * time);
        float by = next >= 1 ? left : left * (next - done) / (1 - done);
        /* A list that builds its rows while it scrolls would freeze if it had to build them all in one frame. */
        if (!(list instanceof ScrollView)) by = Math.min(by, list.getHeight() * 1.5f);
        done = next;
        list.scrollBy(0, toTop * Math.max(1, Math.round(by)));

        if (list.canScrollVertically(toTop) && now - started < LONGEST) list.postOnAnimation(this);
        else scrolling = null;
    }
}
