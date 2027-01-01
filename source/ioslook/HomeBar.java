package ioslook;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.view.View;

/** The iPhone's home bar. Touches go through it to whatever is underneath. */
final class HomeBar extends View {
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);

    HomeBar(Context context) {
        super(context);
        setOutlineProvider(null);
        setElevation(10000f);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void color(boolean dark) {
        int color = dark ? 0xFFFFFFFF : 0xFF000000;
        if (paint.getColor() == color) return;
        paint.setColor(color);
        invalidate();
    }

    @Override
    protected void onDraw(Canvas canvas) {
        float r = getHeight() / 2f;
        canvas.drawRoundRect(0, 0, getWidth(), getHeight(), r, r, paint);
    }
}
