package ioslook;

import android.graphics.Canvas;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;
import android.view.View;

import java.util.Map;
import java.util.WeakHashMap;

/** The iPhone's scroll bar: 3 points wide, round, and 3 points away from the edge. Main thread only. */
final class ThinBar extends Drawable {
    static volatile boolean on;

    /** Lists that have one, with what they had before. */
    private static final Map<View, Drawable[]> LISTS = new WeakHashMap<>();

    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final RectF bar = new RectF();
    private final float point;
    private int alpha = 255;

    private ThinBar(float point) {
        this.point = point;
    }

    /** A list gets its bar when a finger first moves it. */
    static void give(View view) {
        if (LISTS.containsKey(view) || !view.isVerticalScrollBarEnabled()) return;
        if (!view.canScrollVertically(1) && !view.canScrollVertically(-1)) return;
        LISTS.put(view, new Drawable[] { view.getVerticalScrollbarThumbDrawable() });
        view.setVerticalScrollbarThumbDrawable(new ThinBar(view.getResources().getDisplayMetrics().density));
    }

    static void clear() {
        for (Map.Entry<View, Drawable[]> one : LISTS.entrySet()) {
            View view = one.getKey();
            if (view != null) view.setVerticalScrollbarThumbDrawable(one.getValue()[0]);
        }
        LISTS.clear();
    }

    /** Android makes the bar's column as wide as this. The same gap on both sides suits right-to-left languages too. */
    @Override
    public int getIntrinsicWidth() {
        return Math.round(9 * point);
    }

    @Override
    public void draw(Canvas canvas) {
        Rect in = getBounds();
        bar.set(in.left + 3 * point, in.top + 3 * point, in.left + 6 * point, in.bottom - 3 * point);
        paint.setColor(FullScreen.dark ? 0xFFFFFF : 0x000000);
        paint.setAlpha(alpha * (FullScreen.dark ? 50 : 35) / 100);
        canvas.drawRoundRect(bar, 1.5f * point, 1.5f * point, paint);
    }

    @Override
    public void setAlpha(int alpha) {
        this.alpha = alpha;
    }

    @Override
    public void setColorFilter(ColorFilter filter) {}

    @Override
    public int getOpacity() {
        return PixelFormat.TRANSLUCENT;
    }
}
