package systememoji;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.util.LruCache;

import java.io.ByteArrayOutputStream;

/** Draws emoji with the phone's own emoji font and hands them out as PNG files. */
final class Glyphs {
    /** Jumbo emoji are 48dp, so this stays sharp on xxhdpi screens. */
    private static final int SIZE = 160;
    /** Measuring size. Bitmap emoji fonts stop drawing above 256px. */
    private static final float PROBE = 128f;
    /** Plain text glyphs take the paint colour, emoji keep their own. Nothing in an emoji font is pure magenta. */
    private static final int MARK = 0xFFFF00FF;
    /** Marks an emoji the phone can't draw, so Discord's image stays. */
    private static final byte[] NONE = new byte[0];

    private final LruCache<String, byte[]> cache = new PngCache(4 * 1024 * 1024);

    private volatile float fontZoom;

    /** PNG bytes for an asset name, or null when Discord's own image should be used. */
    byte[] png(String assetName) {
        byte[] hit = cache.get(assetName);
        if (hit == null) {
            int[] cps = EmojiName.codePoints(assetName);
            hit = cps == null ? null : render(cps);
            if (hit == null) hit = NONE;
            cache.put(assetName, hit);
        }
        return hit.length == 0 ? null : hit;
    }

    private byte[] render(int[] cps) {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
        paint.setColor(MARK);
        boolean bareKnown = cps.length == 1 && paint.hasGlyph(EmojiName.withoutVs16(cps));

        for (String text : EmojiName.spellings(cps)) {
            if (!bareKnown && !paint.hasGlyph(text)) continue;
            Rect art = new Rect();
            Bitmap bitmap = draw(text, paint, art, 1f);
            if (bitmap == null) continue;

            float zoom = Math.min(fontZoom(), fill(art));
            if (zoom > 1.02f) {
                bitmap.recycle();
                bitmap = draw(text, paint, art, zoom);
                if (bitmap == null) continue;
            }
            ByteArrayOutputStream out = new ByteArrayOutputStream(16 * 1024);
            boolean written = bitmap.compress(Bitmap.CompressFormat.PNG, 100, out);
            bitmap.recycle();
            if (written) return out.toByteArray();
        }
        return null;
    }

    /**
     * Draws the glyph centred on a square, or returns null when the font only has a plain text glyph for it.
     *
     * @param art out: the painted area at zoom 1. In, for any other zoom: that same area, kept inside the square.
     */
    private static Bitmap draw(String text, Paint paint, Rect art, float zoom) {
        Rect box = new Rect();
        paint.setTextSize(PROBE);
        paint.getTextBounds(text, 0, text.length(), box);
        int longest = Math.max(box.width(), box.height());
        if (longest <= 0) return null;

        paint.setTextSize(Math.min(200f, PROBE * SIZE / longest));
        paint.getTextBounds(text, 0, text.length(), box);

        Bitmap bitmap = Bitmap.createBitmap(SIZE, SIZE, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        canvas.translate(shift(art.left, art.right, zoom), shift(art.top, art.bottom, zoom));
        canvas.scale(zoom, zoom);
        canvas.drawText(text, SIZE / 2f - box.exactCenterX(), SIZE / 2f - box.exactCenterY(), paint);

        if (zoom == 1f && !measureArt(bitmap, art)) {
            bitmap.recycle();
            return null;
        }
        return bitmap;
    }

    /** Offset that zooms around the middle, then pulls the art back in if an edge would be cut off. */
    private static float shift(int from, int to, float zoom) {
        if (zoom == 1f) return 0f;
        float middle = SIZE / 2f;
        float offset = middle - middle * zoom;
        float start = from * zoom + offset;
        float end = to * zoom + offset;
        if (start < 0f) return offset - start;
        if (end > SIZE) return offset + SIZE - end;
        return offset;
    }

    /**
     * Emoji fonts leave empty space around each glyph and Discord's images don't. The smiley fills its image edge to
     * edge, so it tells how much this font has to grow to look the same size.
     */
    private float fontZoom() {
        if (fontZoom == 0f) {
            Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG | Paint.FILTER_BITMAP_FLAG | Paint.SUBPIXEL_TEXT_FLAG);
            paint.setColor(MARK);
            Rect art = new Rect();
            Bitmap smiley = draw("\uD83D\uDE00", paint, art, 1f);
            if (smiley != null) smiley.recycle();
            fontZoom = smiley == null ? 1f : Math.max(1f, Math.min(1.4f, fill(art)));
        }
        return fontZoom;
    }

    private static float fill(Rect art) {
        return (SIZE - 1f) / Math.max(1, Math.max(art.width(), art.height()));
    }

    /** Finds the painted area. False when nothing has a colour of its own, which means it is not an emoji glyph. */
    private static boolean measureArt(Bitmap bitmap, Rect art) {
        int[] pixels = new int[SIZE * SIZE];
        bitmap.getPixels(pixels, 0, SIZE, 0, 0, SIZE, SIZE);
        boolean colour = false;
        int left = SIZE, top = SIZE, right = 0, bottom = 0;
        for (int i = 0; i < pixels.length; i++) {
            int p = pixels[i];
            if (Color.alpha(p) < 24) continue;
            int x = i % SIZE;
            int y = i / SIZE;
            left = Math.min(left, x);
            right = Math.max(right, x + 1);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y + 1);
            if (Color.alpha(p) >= 200 && (Color.red(p) < 240 || Color.green(p) > 15 || Color.blue(p) < 240)) colour = true;
        }
        art.set(left, top, right, bottom);
        return colour;
    }

    private static final class PngCache extends LruCache<String, byte[]> {
        PngCache(int maxBytes) {
            super(maxBytes);
        }

        @Override
        protected int sizeOf(String key, byte[] value) {
            return value.length + 64;
        }
    }
}
