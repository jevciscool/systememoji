package discordboost;

import android.app.Activity;
import android.os.Handler;
import android.os.Looper;
import android.view.FrameMetrics;
import android.view.Window;

import java.util.Arrays;
import java.util.Map;

/** Times every frame Android draws for Discord while a test runs. */
final class Frames implements Window.OnFrameMetricsAvailableListener {
    private final float[] times = new float[6000];
    private int count;
    private int missed;
    private Window window;

    synchronized void start(Activity activity) {
        count = 0;
        missed = 0;
        if (activity == null || window != null) return;
        window = activity.getWindow();
        window.addOnFrameMetricsAvailableListener(this, new Handler(Looper.getMainLooper()));
    }

    @Override
    public synchronized void onFrameMetricsAvailable(Window from, FrameMetrics metrics, int dropped) {
        missed += dropped;
        if (count < times.length) times[count++] = metrics.getMetric(FrameMetrics.TOTAL_DURATION) / 1_000_000f;
    }

    synchronized void stop(Map<String, Object> out) {
        if (window != null) {
            try {
                window.removeOnFrameMetricsAvailableListener(this);
            } catch (IllegalArgumentException e) {
                /* The window is gone. */
            }
            window = null;
        }
        summary(Arrays.copyOf(times, count), out);
        out.put("unmeasured", missed);
    }

    /** Slow means a frame missed its turn at 60 per second, the way Android itself counts it. */
    static void summary(float[] all, Map<String, Object> out) {
        Arrays.sort(all);
        int slow = 0;
        int frozen = 0;
        for (float t : all) {
            if (t > 1000f / 60) slow++;
            if (t > 700) frozen++;
        }
        out.put("frames", all.length);
        out.put("slow", all.length == 0 ? 0d : Math.round(1000d * slow / all.length) / 10d);
        out.put("frozen", frozen);
        out.put("middle", at(all, 0.5));
        out.put("bad", at(all, 0.95));
        out.put("worst", at(all, 1));
    }

    private static double at(float[] sorted, double share) {
        if (sorted.length == 0) return 0;
        return Math.round(sorted[(int) Math.round((sorted.length - 1) * share)] * 10) / 10d;
    }
}
