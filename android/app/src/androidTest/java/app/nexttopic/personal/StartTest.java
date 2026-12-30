package app.nexttopic.personal;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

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

    @Test
    public void opensReachesThePhonePartAndSurvivesARebuild() throws Exception {
        try (ActivityScenario<MainActivity> app = ActivityScenario.launch(MainActivity.class)) {
            // The made-up phones with Android 13 and 14 can carry a web view that is too old for the app.
            // Then the page must say so instead of staying empty, and there is nothing more to test on them.
            waitFor(app, "/Chrome\\/\\d+/.test(navigator.userAgent) && document.readyState === 'complete'", "true");
            if ("true".equals(ask(app, "Number(/Chrome\\/(\\d+)/.exec(navigator.userAgent)[1]) < 140"))) {
                waitFor(app, "document.documentElement.dataset.app", "\"old-webview\"");
                assertTrue(ask(app, "document.body.textContent").contains("Android System WebView"));
                return;
            }
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
            assertEquals("\"https://localhost\"", ask(app, "location.origin"));
            // Set by the page from Phone.info(): the page and the Java part can talk
            assertTrue(ask(app, "String(Number(document.documentElement.dataset.webview) >= 140)").contains("true"));
            // The page must be told how high the bars are, on every Android version
            assertTrue(ask(app, "getComputedStyle(document.documentElement).getPropertyValue('--safe-area-inset-top')").contains("px"));
            // Android's text size reaches the page as a number, and the web view doesn't enlarge anything by itself
            assertTrue(ask(app, "String(Number(getComputedStyle(document.documentElement).getPropertyValue('--text-scale')) >= 0.85)").contains("true"));
            app.onActivity(activity -> assertEquals(100, activity.getBridge().getWebView().getSettings().getTextZoom()));
            app.recreate();
            waitFor(app, "document.documentElement.dataset.app", "\"ready\"");
        }
    }

    private static void waitFor(ActivityScenario<MainActivity> app, String script, String wanted) throws Exception {
        String seen = null;
        for (int i = 0; i < 60; i++) {
            seen = ask(app, script);
            if (wanted.equals(seen)) return;
            Thread.sleep(500);
        }
        assertEquals(script, wanted, seen);
    }

    private static String ask(ActivityScenario<MainActivity> app, String script) throws Exception {
        CountDownLatch done = new CountDownLatch(1);
        AtomicReference<String> answer = new AtomicReference<>();
        app.onActivity(activity ->
            activity.getBridge().getWebView().evaluateJavascript(script, value -> {
                answer.set(value);
                done.countDown();
            })
        );
        assertTrue("the page did not answer: " + script, done.await(10, TimeUnit.SECONDS));
        return answer.get();
    }
}
