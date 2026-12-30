package app.nexttopic.personal;

import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(PhonePlugin.class);
        // Android hands an old share over again when it rebuilds the app. Only a fresh start may use it.
        if (savedInstanceState != null) {
            setIntent(new Intent(Intent.ACTION_MAIN));
        }
        super.onCreate(savedInstanceState);
        // Capacitor 9 needs this line on Android 13 and 14, and it must come after super.onCreate
        EdgeToEdge.enable(this);
        // Without this line Android lays a grey veil over the bar with the three buttons
        getWindow().setNavigationBarContrastEnforced(false);
        WebView page = getBridge().getWebView();
        // The page gets Android's text size as a number and grows by it. The web view must not grow it a second time
        page.getSettings().setTextZoom(100);
        Look look = Look.stored(this);
        look.show(this, page);
        // Capacitor's own part for the bars sets the colour of their signs a moment later, so set it again after that
        page.post(() -> look.show(this, page));
    }
}
