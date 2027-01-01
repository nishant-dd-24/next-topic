package app.nexttopic.personal;

import static org.junit.Assert.assertEquals;

import android.content.Intent;
import android.os.ParcelFileDescriptor;
import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Assume;
import org.junit.Test;
import org.junit.runner.RunWith;

/** The whole file on a made-up phone: the page opens, reaches the Java part, and survives being rebuilt. */
@RunWith(AndroidJUnit4.class)
public class StartTest {

    /** The version of this phone's web view, the first number of it: 140 is the oldest that can show the app */
    private static final int VIEW = Integer.parseInt(WebView.getCurrentWebViewPackage().versionName.split("\\.")[0]);

    @Test
    public void opensReachesThePhonePartAndSurvivesARebuild() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            // The made-up phones can carry a web view that is too old for the app. Then the page must say so instead of
            // staying empty, and there is nothing more to test on them. What counts is the words: they come last and stay.
            // The mark data-app comes a moment before them, and the page behind them may write over it.
            if (VIEW < 140) {
                waitFor(app, "document.body !== null && document.body.textContent.includes('Android System WebView')", "true");
                return;
            }
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
            waitFor(app, "location.origin", "\"https://localhost\"");
            // Set by the page from Phone.info(): the page and the Java part can talk
            waitFor(app, "Number(document.documentElement.dataset.webview) >= 140", "true");
            // The page must be told how high the bars are, on every Android version
            waitFor(app, "getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top').includes('px')", "true");
            // Android's text size reaches the page as a number, and the web view doesn't enlarge anything by itself
            waitFor(app, "Number(getComputedStyle(document.documentElement).getPropertyValue('--text-scale')) >= 0.85", "true");
            app.onActivity(activity -> assertEquals(100, activity.getBridge().getWebView().getSettings().getTextZoom()));
            app.recreate();
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
        }
    }

    @Test
    public void aShareSurvivesRebuildsUntilItIsDiscarded() throws Exception {
        Assume.assumeTrue(VIEW >= 140);
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
            // An empty page fetches nothing, so the share is still waiting when Android rebuilds the app
            app.onActivity(activity -> activity.getBridge().getWebView().loadUrl("about:blank"));
            waitFor(app, "location.href", "\"about:blank\"");
            Intent share = new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, "Kept over a rebuild");
            app.onActivity(activity -> InstrumentationRegistry.getInstrumentation().callActivityOnNewIntent(activity, share));
            app.recreate();
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
            waitFor(app, SHOWN, "true");
            // The page has it now, and its form stands open. Another rebuild must not lose it either
            app.recreate();
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
            waitFor(app, SHOWN, "true");
            // Once it is thrown away, no rebuild brings it back
            ask(app, "[...document.querySelectorAll('button')].find((button) => button.textContent.trim() === 'Discard').click()");
            waitFor(app, SHOWN, "false");
            Thread.sleep(1000);
            app.recreate();
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
            Thread.sleep(2000);
            assertEquals("false", ask(app, SHOWN));
        }
    }

    @Test
    public void followsTheTextSizeWhileItIsOpen() throws Exception {
        Assume.assumeTrue(VIEW >= 140);
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
            shell("settings put system font_scale 1.5");
            waitFor(app, "Number(getComputedStyle(document.documentElement).getPropertyValue('--text-scale')) === 1.5", "true");
        } finally {
            shell("settings put system font_scale 1.0");
        }
    }

    private static final String SHOWN =
        "(document.body.textContent + [...document.querySelectorAll('textarea, input')].map((field) => field.value).join(' ')).includes('Kept over a rebuild')";

    private static void shell(String command) throws Exception {
        try (
            ParcelFileDescriptor out = InstrumentationRegistry.getInstrumentation().getUiAutomation().executeShellCommand(command);
            InputStream words = new ParcelFileDescriptor.AutoCloseInputStream(out)
        ) {
            while (words.read() != -1);
        }
    }

    /** Asks until the answer is the wanted one, for a minute at most: none of these things is there at once. */
    private static void waitFor(ActivityScenario<MainActivity> app, String script, String wanted) throws Exception {
        String seen;
        long end = System.nanoTime() + TimeUnit.SECONDS.toNanos(60);
        do {
            seen = ask(app, script);
            if (wanted.equals(seen)) return;
            Thread.sleep(250);
        } while (System.nanoTime() < end);
        assertEquals("web view " + VIEW + ", " + script, wanted, seen);
    }

    /** What the page answers, or null: while one page takes the place of another, a question can get lost. */
    private static String ask(ActivityScenario<MainActivity> app, String script) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> answer = new AtomicReference<>();
        app.onActivity(activity ->
            activity.getBridge().getWebView().evaluateJavascript(script, value -> {
                answer.set(value);
                done.countDown();
            })
        );
        return done.await(5, TimeUnit.SECONDS) ? answer.get() : null;
    }
}
