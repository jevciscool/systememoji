package ioslook;

import android.graphics.Rect;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewParent;
import android.view.animation.AnimationUtils;
import android.webkit.WebView;

import java.lang.ref.WeakReference;
import java.util.ArrayDeque;
import java.util.Iterator;
import java.util.Map;
import java.util.WeakHashMap;

/**
 * Stretches a list past its edge the way an iPhone does, in place of Android's glow.
 *
 * Android tells an EdgeEffect when a list is pulled past its edge. From then on the list is moved here and is shown a
 * finger that stands still, so it doesn't scroll again until the stretch is back to zero. Moving only changes the
 * view's translation and clip, which costs no redrawing. All of this runs on the main thread.
 */
final class Bounce implements Runnable {
    static volatile boolean on;

    /** Views handling a touch right now, innermost last. */
    private static final ArrayDeque<View> HANDLING = new ArrayDeque<>();
    private static final Map<View, Bounce> MOVING = new WeakHashMap<>();
    /** The list touched last. A fling that reaches an edge came from it. */
    private static WeakReference<View> flung = new WeakReference<>(null);

    private static long time;
    private static float x, y, lastX, lastY, downX, downY;

    private final WeakReference<View> owner;
    private final boolean upright;
    private final Rect clip;
    private float base;
    private float set;

    private float stretch;
    private float pull;
    private boolean held;
    private int finger;
    private float at;
    private float from;
    private float eaten;
    private float shift;

    private float speed;
    private long moved;
    private float startPlace;
    private long started;

    private Bounce(View view, boolean upright) {
        owner = new WeakReference<>(view);
        this.upright = upright;
        clip = view.getClipBounds();
        base = set = upright ? view.getTranslationY() : view.getTranslationX();
    }

    /* ---------- what the hooks call ---------- */

    static void before(View view, MotionEvent event) {
        HANDLING.addLast(view);
        if (event.getEventTime() != time || event.getActionMasked() == MotionEvent.ACTION_DOWN) {
            time = event.getEventTime();
            lastX = x;
            lastY = y;
            x = event.getRawX();
            y = event.getRawY();
            if (event.getActionMasked() == MotionEvent.ACTION_DOWN) {
                lastX = downX = x;
                lastY = downY = y;
            }
        }
        Bounce bounce = MOVING.isEmpty() ? null : MOVING.get(view);
        if (bounce != null) bounce.touch(view, event);
    }

    static void after(View view, MotionEvent event) {
        HANDLING.pollLast();
        Bounce bounce = MOVING.isEmpty() ? null : MOVING.get(view);
        if (bounce != null) bounce.untouch(event);
        int action = event.getActionMasked();
        if (action != MotionEvent.ACTION_UP && action != MotionEvent.ACTION_CANCEL) return;
        if (scrolls(view)) flung = new WeakReference<>(view);
        if (bounce != null) bounce.letGo(view, event.getEventTime());
    }

    /** True when the glow should stay away. */
    static boolean pulled(float distance) {
        View view = HANDLING.peekLast();
        if (view instanceof WebView) return false;
        if (view == null || view.getWidth() == 0 || view.getHeight() == 0) return true;

        boolean upright = vertical(view);
        float finger = upright ? y - lastY : x - lastX;
        float far = Math.min(Math.abs(finger), Math.abs(distance) * (upright ? view.getHeight() : view.getWidth()));
        if (far == 0) return true;

        Bounce bounce = MOVING.get(view);
        if (bounce == null) {
            bounce = new Bounce(view, upright);
            bounce.hold(upright ? y : x, 0);
            MOVING.put(view, bounce);
        } else if (!bounce.held || bounce.pull != 0 || bounce.upright != upright) {
            return true;
        }
        bounce.pull = Math.signum(finger) * far;
        bounce.move(view, Rubber.stretch(bounce.pull, bounce.size(view)), time);
        return true;
    }

    /** True when the glow should stay away. */
    static boolean absorbed(int velocity) {
        View view = flung.get();
        if (view instanceof WebView) return false;
        if (view == null || !view.isAttachedToWindow() || MOVING.containsKey(view)) return true;
        boolean upright = vertical(view);
        boolean start = upright ? !view.canScrollVertically(-1) : !view.canScrollHorizontally(-1);
        boolean end = upright ? !view.canScrollVertically(1) : !view.canScrollHorizontally(1);
        if (start == end) return true;

        /* About 150 points at the very fastest. */
        float fastest = 4000 * view.getResources().getDisplayMetrics().density;
        float speed = Math.min(Math.abs(velocity), fastest) * (start ? 1 : -1) * facing(view, upright, true);
        Bounce bounce = new Bounce(view, upright);
        MOVING.put(view, bounce);
        bounce.springBack(view, speed);
        return true;
    }

    /** Puts every list back. */
    static void clear() {
        for (Iterator<Bounce> it = MOVING.values().iterator(); it.hasNext(); ) {
            Bounce bounce = it.next();
            it.remove();
            View view = bounce.owner.get();
            if (view != null) bounce.place(view, 0);
        }
        HANDLING.clear();
    }

    /* ---------- where things are ---------- */

    private static boolean scrolls(View view) {
        return view.canScrollVertically(1) || view.canScrollVertically(-1)
                || view.canScrollHorizontally(1) || view.canScrollHorizontally(-1);
    }

    private static boolean vertical(View view) {
        if (view.canScrollVertically(1) || view.canScrollVertically(-1)) return true;
        if (view.canScrollHorizontally(1) || view.canScrollHorizontally(-1)) return false;
        return Math.abs(y - downY) >= Math.abs(x - downX);
    }

    /** -1 when the list is drawn upside down, which is how React shows lists that start at the bottom. */
    private static int facing(View view, boolean upright, boolean own) {
        int facing = 1;
        if (own && (upright ? view.getScaleY() : view.getScaleX()) < 0) facing = -1;
        for (ViewParent p = view.getParent(); p instanceof View; p = p.getParent()) {
            if ((upright ? ((View) p).getScaleY() : ((View) p).getScaleX()) < 0) facing = -facing;
        }
        return facing;
    }

    private float size(View view) {
        return upright ? view.getHeight() : view.getWidth();
    }

    private float raw(MotionEvent event, int index) {
        return upright ? event.getRawY(index) : event.getRawX(index);
    }

    /**
     * Moves the list on screen, and keeps it from covering what is around it. Whole pixels keep text sharp, and keep
     * the finger perfectly still for lists that round touches down.
     */
    private void place(View view, float to) {
        int next = Math.round(to);
        stretch = next;
        int outer = facing(view, upright, false);
        int w = view.getWidth();
        int h = view.getHeight();
        float now = upright ? view.getTranslationY() : view.getTranslationX();
        base += now - set;
        set = base + next * outer;
        if (upright) view.setTranslationY(set);
        else view.setTranslationX(set);

        if (next == 0) {
            view.setClipBounds(clip);
            return;
        }
        int off = next * facing(view, upright, true);
        view.setClipBounds(upright ? new Rect(0, -off, w, h - off) : new Rect(-off, 0, w - off, h));
    }

    private void move(View view, float next, long when) {
        if (moved != 0 && when > moved) speed = (next - stretch) * 1000f / (when - moved);
        moved = when;
        place(view, next);
    }

    /* ---------- a finger on the list ---------- */

    private void hold(float where, int pointer) {
        held = true;
        at = where;
        finger = pointer;
        from = stretch;
        eaten = 0;
        speed = 0;
        moved = 0;
    }

    private void touch(View view, MotionEvent event) {
        int action = event.getActionMasked();
        int index = event.getActionIndex();
        /* The touch was placed in the list before this event moves it. */
        float was = stretch;
        if (!held) {
            if (action != MotionEvent.ACTION_DOWN && action != MotionEvent.ACTION_MOVE) return;
            view.removeCallbacks(this);
            hold(raw(event, 0), event.getPointerId(0));
            pull = Rubber.pull(stretch, size(view));
        } else if (action == MotionEvent.ACTION_POINTER_DOWN) {
            finger = event.getPointerId(index);
            at = raw(event, index);
        } else if (action == MotionEvent.ACTION_POINTER_UP) {
            if (event.getPointerId(index) == finger) {
                int other = index == 0 ? 1 : 0;
                finger = event.getPointerId(other);
                at = raw(event, other);
            }
        } else if (action == MotionEvent.ACTION_MOVE) {
            int known = Math.max(0, event.findPointerIndex(finger));
            float by = raw(event, known) - at;
            at += by;
            if (pull != 0) {
                float next = pull + by;
                float rest = 0;
                if (next * pull <= 0) {
                    rest = next;
                    next = 0;
                }
                pull = next;
                eaten += by - rest;
                move(view, Rubber.stretch(pull, size(view)), event.getEventTime());
            }
        }

        /* Undo what moving the list did to the touch, then hide the part that went into the stretch. */
        shift = (was - from - eaten) * facing(view, upright, true);
        offset(event, shift);
    }

    private void untouch(MotionEvent event) {
        offset(event, -shift);
        shift = 0;
    }

    private void offset(MotionEvent event, float by) {
        if (by != 0) event.offsetLocation(upright ? 0 : by, upright ? by : 0);
    }

    private void letGo(View view, long when) {
        if (!held) return;
        held = false;
        pull = 0;
        if (stretch == 0) {
            MOVING.remove(view);
            return;
        }
        float fastest = 4000 * view.getResources().getDisplayMetrics().density;
        springBack(view, when - moved > 50 ? 0 : Math.max(-fastest, Math.min(fastest, speed)));
    }

    /* ---------- letting go ---------- */

    private void springBack(View view, float fast) {
        startPlace = stretch;
        speed = fast;
        started = AnimationUtils.currentAnimationTimeMillis();
        view.postOnAnimation(this);
    }

    @Override
    public void run() {
        View view = owner.get();
        if (view == null || held) return;
        float seconds = (AnimationUtils.currentAnimationTimeMillis() - started) / 1000f;
        float next = Rubber.spring(startPlace, speed, seconds);
        boolean crossed = startPlace != 0 && next * startPlace < 0;
        boolean settled = seconds > 0.1f && Math.abs(next) < 0.5f;
        if (crossed || settled || seconds > 2 || !view.isAttachedToWindow()) {
            MOVING.remove(view);
            place(view, 0);
            return;
        }
        place(view, next);
        view.postOnAnimation(this);
    }
}
