package app.nexttopic.personal;

import android.content.Context;
import android.util.AtomicFile;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.regex.Pattern;

/** The second copy of everything that GitHub does not have yet. Android never clears this folder by itself. */
final class UnsentFiles {

    static final int MAX_BYTES = 2_000_000;
    private static final Pattern NAME = Pattern.compile("[a-z0-9][a-z0-9-]{0,79}");
    private static final String END = ".json";

    private final File dir;

    UnsentFiles(Context context) {
        dir = new File(context.getNoBackupFilesDir(), "unsent");
    }

    void put(String name, String text) throws IOException {
        byte[] bytes = text.getBytes(StandardCharsets.UTF_8);
        if (bytes.length > MAX_BYTES) throw new IOException("too big");
        File target = file(name);
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("folder");
        AtomicFile atomic = new AtomicFile(target);
        FileOutputStream out = atomic.startWrite();
        try {
            out.write(bytes);
            atomic.finishWrite(out);
        } catch (IOException e) {
            atomic.failWrite(out);
            throw e;
        }
        // finishWrite reports no error, so read the file back
        if (!text.equals(get(name))) throw new IOException("not written");
    }

    String get(String name) throws IOException {
        return new String(new AtomicFile(file(name)).readFully(), StandardCharsets.UTF_8);
    }

    void remove(String name) throws IOException {
        File target = file(name);
        new AtomicFile(target).delete();
        if (target.exists()) throw new IOException("not removed");
    }

    List<String> names() {
        List<String> found = new ArrayList<>();
        String[] all = dir.list();
        if (all != null) {
            for (String each : all) {
                if (each.endsWith(END)) found.add(each.substring(0, each.length() - END.length()));
            }
        }
        Collections.sort(found);
        return found;
    }

    private File file(String name) throws IOException {
        if (name == null || !NAME.matcher(name).matches()) throw new IOException("name");
        return new File(dir, name + END);
    }
}
