package discordboost;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.Parcel;
import android.os.ParcelFileDescriptor;
import android.os.Process;
import android.os.ResultReceiver;

import dalvik.system.PathClassLoader;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileReader;
import java.io.IOException;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Has Android compile all of Discord's Android code to machine code.
 *
 * A patched Discord runs from a copy of its apk in the app's cache folder. Android only ever compiles such a copy
 * bit by bit, while the phone is idle and charging, and apps can't compile their own code any more. The system's
 * package service can, and on Android 10 it does so for any app that asks.
 */
final class Compiler implements Runnable {
    private static final int SHELL_COMMAND = ('_' << 24) | ('C' << 16) | ('M' << 8) | 'D';
    private static final long ROOM = 700L * 1024 * 1024;

    private final Context context;
    private volatile boolean busy;
    private volatile long began;
    private volatile String error;
    private volatile String said;

    Compiler(Context context) {
        this.context = context;
    }

    /** The apk Discord really runs from. */
    private File apk() {
        File best = null;
        File[] copies = new File(context.getDataDir(), "cache/lspatch/origin").listFiles();
        if (copies != null) for (File f : copies) {
            if (f.getName().endsWith(".apk") && (best == null || f.lastModified() > best.lastModified())) best = f;
        }
        return best != null ? best : new File(context.getApplicationInfo().sourceDir);
    }

    private boolean copied(File apk) {
        return apk.getPath().startsWith(context.getDataDir().getPath());
    }

    void describe(Map<String, Object> out) {
        File apk = apk();
        File odex = Oat.odex(apk, Process.is64Bit());
        out.put("apk", apk.getName());
        out.put("copied", copied(apk));
        out.put("filter", Oat.filter(odex));
        out.put("megabytes", odex == null ? 0 : (int) (odex.length() >> 20));
        out.put("runs", odex != null && Oat.runs(maps(), "/" + apk.getParentFile().getName() + "/oat/"
                + odex.getParentFile().getName() + "/" + odex.getName()));
        out.put("debuggable", (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0);
        out.put("busy", busy);
        out.put("seconds", busy ? (int) ((System.nanoTime() - began) / 1_000_000_000L) : 0);
        out.put("error", error);
        out.put("said", said);
    }

    private static List<String> maps() {
        List<String> lines = new ArrayList<>();
        try (BufferedReader in = new BufferedReader(new FileReader("/proc/self/maps"))) {
            String line;
            while ((line = in.readLine()) != null) if (line.endsWith(".odex")) lines.add(line);
        } catch (IOException e) {
            /* Shown as not running. */
        }
        return lines;
    }

    synchronized void start() {
        if (busy) return;
        busy = true;
        began = System.nanoTime();
        error = null;
        said = null;
        new Thread(this, "discord-boost").start();
    }

    @Override
    public void run() {
        try {
            compile();
        } catch (Throwable t) {
            error = String.valueOf(t);
        } finally {
            busy = false;
        }
    }

    private boolean done() {
        return "speed".equals(Oat.filter(Oat.odex(apk(), Process.is64Bit())));
    }

    private void compile() {
        File apk = apk();
        if (apk.getParentFile().getUsableSpace() < ROOM) {
            error = "Free up about 700 MB of storage first";
            return;
        }
        String[] ask = copied(apk)
                ? new String[] { "compile", "--secondary-dex", "-m", "speed", "-f", context.getPackageName() }
                : new String[] { "compile", "-m", "speed", "-f", context.getPackageName() };

        said = command(ask);
        if (done()) return;
        /* Android only compiles files it has seen an app load. Loading the copy once more reports it again. */
        if (copied(apk)) new PathClassLoader(apk.getPath(), Object.class.getClassLoader());
        said += " | " + binder(ask);
        if (!done()) error = "Android didn't compile it";
    }

    private static String command(String[] ask) {
        List<String> line = new ArrayList<>();
        line.add("/system/bin/cmd");
        line.add("package");
        for (String a : ask) line.add(a);
        try {
            java.lang.Process cmd = new ProcessBuilder(line).redirectErrorStream(true).start();
            cmd.getOutputStream().close();
            String answer = read(cmd.getInputStream());
            return answer + " (" + cmd.waitFor() + ")";
        } catch (Exception e) {
            return String.valueOf(e);
        }
    }

    /** The same request without the "cmd" program, for phones that don't let apps start it. */
    private static String binder(String[] ask) {
        Parcel data = Parcel.obtain();
        Parcel reply = Parcel.obtain();
        ParcelFileDescriptor[] pipe = null;
        try (ParcelFileDescriptor none = ParcelFileDescriptor.open(new File("/dev/null"), ParcelFileDescriptor.MODE_READ_ONLY)) {
            IBinder service = (IBinder) Class.forName("android.os.ServiceManager")
                    .getMethod("getService", String.class).invoke(null, "package");
            pipe = ParcelFileDescriptor.createPipe();
            data.writeFileDescriptor(none.getFileDescriptor());
            data.writeFileDescriptor(pipe[1].getFileDescriptor());
            data.writeFileDescriptor(pipe[1].getFileDescriptor());
            data.writeStringArray(ask);
            data.writeStrongBinder(null);
            new ResultReceiver(new Handler(Looper.getMainLooper())).writeToParcel(data, 0);
            service.transact(SHELL_COMMAND, data, reply, 0);
            reply.readException();
            pipe[1].close();
            return read(new ParcelFileDescriptor.AutoCloseInputStream(pipe[0]));
        } catch (Throwable t) {
            return String.valueOf(t);
        } finally {
            data.recycle();
            reply.recycle();
            if (pipe != null) for (ParcelFileDescriptor end : pipe) {
                try {
                    end.close();
                } catch (IOException e) {
                    /* Already closed. */
                }
            }
        }
    }

    private static String read(InputStream from) throws IOException {
        StringBuilder text = new StringBuilder();
        try (BufferedReader in = new BufferedReader(new InputStreamReader(from))) {
            String line;
            while ((line = in.readLine()) != null && text.length() < 2000) text.append(line.trim()).append(' ');
        }
        return text.toString().trim();
    }

    /** Back to how it was. Only the compiled copies go, never the apk. */
    void undo() {
        File odex = Oat.odex(apk(), Process.is64Bit());
        if (odex == null || !copied(odex)) return;
        String name = odex.getName().substring(0, odex.getName().length() - 5);
        for (String end : new String[] { ".odex", ".vdex", ".art" }) new File(odex.getParentFile(), name + end).delete();
        said = null;
        error = null;
    }
}
