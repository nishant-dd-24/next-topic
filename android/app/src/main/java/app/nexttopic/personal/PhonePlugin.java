package app.nexttopic.personal;

import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.res.Configuration;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.view.WindowManager;
import android.webkit.WebView;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Pattern;
import org.json.JSONException;

/** Everything the page can't do by itself inside an Android app. Error texts never contain a value. */
@CapacitorPlugin(name = "Phone")
public class PhonePlugin extends Plugin {

    static final int MAX_TEXT = 100_000;
    static final int MAX_SPOKEN = 3_500;
    private static final Set<String> VAULT_NAMES = Set.of("github", "openrouter", "google", "meta");
    /** An added service: its key lies under its address */
    private static final Pattern VAULT_ADDRESS = Pattern.compile("https://[!-~]{1,292}");
    private static final String CARRY_ON = "app.nexttopic.personal.CARRY_ON";
    private static final String ASK = "app.nexttopic.personal.ASK";

    private KeyVault vault;
    private UnsentFiles unsent;
    private JSObject launch;
    private TextToSpeech voice;
    private boolean voiceReady;

    @Override
    public void load() {
        vault = new KeyVault(getContext());
        unsent = new UnsentFiles(getContext());
    }

    // --- keys

    static boolean isVaultName(String name) {
        return name != null && (VAULT_NAMES.contains(name) || VAULT_ADDRESS.matcher(name).matches());
    }

    @PluginMethod
    public void keyPut(PluginCall call) {
        String name = call.getString("name");
        String value = call.getString("value");
        if (!isVaultName(name) || value == null || value.isEmpty() || value.length() > 500) {
            call.reject("bad arguments", "PHONE_ARGS");
            return;
        }
        try {
            vault.put(name, value);
            call.resolve();
        } catch (Exception e) {
            call.reject("the key could not be saved", "PHONE_KEY_WRITE");
        }
    }

    @PluginMethod
    public void keyGet(PluginCall call) {
        String name = call.getString("name");
        if (!isVaultName(name)) {
            call.reject("bad arguments", "PHONE_ARGS");
            return;
        }
        JSObject result = new JSObject();
        try {
            String value = vault.get(name);
            result.put("state", value == null ? "none" : "ok");
            if (value != null) result.put("value", value);
        } catch (KeyVault.Unreadable e) {
            result.put("state", "unreadable");
        }
        call.resolve(result);
    }

    @PluginMethod
    public void keyRemove(PluginCall call) {
        String name = call.getString("name");
        if (!isVaultName(name)) {
            call.reject("bad arguments", "PHONE_ARGS");
            return;
        }
        try {
            vault.remove(name);
            call.resolve();
        } catch (Exception e) {
            call.reject("the key could not be removed", "PHONE_KEY_WRITE");
        }
    }

    // --- the second copy of unsent answers

    @PluginMethod
    public void unsentPut(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("bad arguments", "PHONE_ARGS");
            return;
        }
        try {
            unsent.put(call.getString("name"), text);
            call.resolve();
        } catch (Exception e) {
            call.reject("the second copy could not be written", "PHONE_FILE_WRITE");
        }
    }

    @PluginMethod
    public void unsentGet(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("text", unsent.get(call.getString("name")));
            call.resolve(result);
        } catch (Exception e) {
            call.reject("the second copy could not be read", "PHONE_FILE_READ");
        }
    }

    @PluginMethod
    public void unsentRemove(PluginCall call) {
        try {
            unsent.remove(call.getString("name"));
            call.resolve();
        } catch (Exception e) {
            call.reject("the second copy could not be removed", "PHONE_FILE_WRITE");
        }
    }

    @PluginMethod
    public void unsentNames(PluginCall call) {
        JSArray names = new JSArray();
        for (String name : unsent.names()) names.put(name);
        JSObject result = new JSObject();
        result.put("names", names);
        call.resolve(result);
    }

    // --- shares and long-press shortcuts

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String action = intent == null ? null : intent.getAction();
        if (action == null || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        JSObject found = new JSObject();
        if (Intent.ACTION_SEND.equals(action) && "text/plain".equals(intent.getType())) {
            CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
            CharSequence title = intent.getCharSequenceExtra(Intent.EXTRA_SUBJECT);
            if (text == null) return;
            found.put("kind", "share");
            found.put("text", cut(text, MAX_TEXT));
            found.put("title", title == null ? "" : cut(title, 200));
            found.put("cut", text.length() > MAX_TEXT);
        } else if (CARRY_ON.equals(action)) {
            found.put("kind", "carry-on");
        } else if (ASK.equals(action)) {
            found.put("kind", "ask");
        } else {
            return;
        }
        keep(found);
    }

    private void keep(JSObject found) {
        synchronized (this) {
            launch = found;
        }
        notifyListeners("launch", new JSObject(), true);
    }

    /** What the page hasn't fetched yet, for the time in which Android rebuilds the app. Null when nothing waits */
    synchronized String waiting() {
        return launch == null ? null : launch.toString();
    }

    void waitAgain(String saved) {
        if (saved == null) return;
        try {
            keep(new JSObject(saved));
        } catch (JSONException e) {
            // Only what waiting() wrote gets here
            throw new IllegalStateException(e);
        }
    }

    /** Android's text size can change while the app stays open, from the quick settings. The page asks for it anew */
    @Override
    protected void handleOnConfigurationChanged(Configuration now) {
        super.handleOnConfigurationChanged(now);
        getBridge().triggerWindowJSEvent("textsize");
    }

    /** Hands the waiting share or shortcut over once. */
    @PluginMethod
    public void takeLaunch(PluginCall call) {
        JSObject found;
        synchronized (this) {
            found = launch;
            launch = null;
        }
        if (found == null) {
            found = new JSObject();
            found.put("kind", "none");
        }
        call.resolve(found);
    }

    private static String cut(CharSequence text, int max) {
        return text.length() <= max ? text.toString() : text.subSequence(0, max).toString();
    }

    // --- clipboard, only after a tap

    private ClipboardManager clipboard() {
        return (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
    }

    @PluginMethod
    public void clipboardRead(PluginCall call) {
        JSObject result = new JSObject();
        ClipData clip = clipboard().getPrimaryClip();
        CharSequence text = clip == null || clip.getItemCount() == 0 ? null : clip.getItemAt(0).getText();
        result.put("text", text == null ? "" : cut(text, MAX_TEXT));
        result.put("cut", text != null && text.length() > MAX_TEXT);
        call.resolve(result);
    }

    @PluginMethod
    public void clipboardWrite(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("bad arguments", "PHONE_ARGS");
            return;
        }
        clipboard().setPrimaryClip(ClipData.newPlainText("Next Topic", text));
        call.resolve();
    }

    @PluginMethod
    public void clipboardClear(PluginCall call) {
        clipboard().clearPrimaryClip();
        call.resolve();
    }

    // --- reading aloud

    @PluginMethod
    public void speak(PluginCall call) {
        String text = call.getString("text");
        if (text == null || text.isEmpty() || text.length() > MAX_SPOKEN) {
            call.reject("bad arguments", "PHONE_ARGS");
            return;
        }
        getActivity().runOnUiThread(() -> {
            if (voice != null && voiceReady) {
                say(text, call);
                return;
            }
            if (voice != null) voice.shutdown();
            voice = new TextToSpeech(getContext(), status ->
                getActivity().runOnUiThread(() -> {
                    int language = status == TextToSpeech.SUCCESS ? voice.setLanguage(Locale.US) : TextToSpeech.LANG_NOT_SUPPORTED;
                    voiceReady = language >= TextToSpeech.LANG_AVAILABLE;
                    if (!voiceReady) {
                        call.reject("no English voice on this phone", "PHONE_NO_VOICE");
                        return;
                    }
                    voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String id) {}

                        @Override
                        public void onDone(String id) {
                            notifyListeners("speechEnd", new JSObject(), false);
                        }

                        @Override
                        @SuppressWarnings("deprecation")
                        public void onError(String id) {
                            notifyListeners("speechEnd", new JSObject(), false);
                        }
                    });
                    say(text, call);
                })
            );
        });
    }

    private void say(String text, PluginCall call) {
        if (voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, "reply") == TextToSpeech.SUCCESS) call.resolve();
        else call.reject("the voice did not start", "PHONE_NO_VOICE");
    }

    @PluginMethod
    public void stopSpeaking(PluginCall call) {
        getActivity().runOnUiThread(() -> {
            if (voice != null) voice.stop();
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (voice != null) voice.shutdown();
        voice = null;
        voiceReady = false;
        super.handleOnDestroy();
    }

    // --- screen and device

    /** On while a key can be typed: no screenshots, and an empty picture in the list of recent apps. */
    @PluginMethod
    public void secureScreen(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
            call.resolve();
        });
    }

    /** Theme and light, for the opening screen, the ground behind the page and the signs in the bars. */
    @PluginMethod
    public void setLook(PluginCall call) {
        String theme = call.getString("theme");
        String light = call.getString("light");
        if (!Look.known(theme, light)) {
            call.reject("bad arguments", "PHONE_ARGS");
            return;
        }
        Look look = Look.store(getContext(), theme, light);
        getActivity().runOnUiThread(() -> {
            look.show(getActivity(), getBridge().getWebView());
            call.resolve();
        });
    }

    /** On while a question is open. The page turns it off again 5 minutes after the last touch. */
    @PluginMethod
    public void keepAwake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void info(PluginCall call) {
        JSObject result = new JSObject();
        PackageInfo web = WebView.getCurrentWebViewPackage();
        result.put("webView", web == null || web.versionName == null ? "" : web.versionName);
        result.put("freeBytes", getContext().getFilesDir().getUsableSpace());
        result.put("fontScale", (double) getContext().getResources().getConfiguration().fontScale);
        call.resolve(result);
    }
}
