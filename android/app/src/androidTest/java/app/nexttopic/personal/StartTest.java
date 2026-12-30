package app.nexttopic.personal;

import static org.junit.Assert.assertEquals;

import android.webkit.WebView;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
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
