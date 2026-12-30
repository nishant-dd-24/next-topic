package app.nexttopic.personal;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.drawable.ColorDrawable;
import android.view.Window;
import android.webkit.WebView;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import java.util.Set;

/** Theme and light as Android needs them before the page runs. The page's own copy decides, this one follows it. */
final class Look {

    private static final Set<String> THEMES = Set.of("charcoal", "rosewood", "gold");
    private static final Set<String> LIGHTS = Set.of("night", "day", "auto");

    final String theme;
    final String light;

    private Look(String theme, String light) {
        this.theme = theme;
        this.light = light;
    }

    static boolean known(String theme, String light) {
        return theme != null && light != null && THEMES.contains(theme) && LIGHTS.contains(light);
    }

    static Look stored(Context context) {
        SharedPreferences kept = context.getSharedPreferences("look", Context.MODE_PRIVATE);
        String theme = kept.getString("theme", "charcoal");
        String light = kept.getString("light", "night");
        return known(theme, light) ? new Look(theme, light) : new Look("charcoal", "night");
    }

    static Look store(Context context, String theme, String light) {
        context.getSharedPreferences("look", Context.MODE_PRIVATE).edit().putString("theme", theme).putString("light", light).apply();
        return new Look(theme, light);
    }

    /** The colour behind everything, so that nothing flashes before the page has drawn itself */
    private int ground() {
        switch (theme + " " + light) {
            case "charcoal day": return R.color.ground_charcoal_day;
            case "charcoal auto": return R.color.ground_charcoal_auto;
            case "rosewood night": return R.color.ground_rosewood_night;
            case "rosewood day": return R.color.ground_rosewood_day;
            case "rosewood auto": return R.color.ground_rosewood_auto;
            case "gold night": return R.color.ground_gold_night;
            case "gold day": return R.color.ground_gold_day;
            case "gold auto": return R.color.ground_gold_auto;
            default: return R.color.ground_charcoal_night;
        }
    }

    /** The opening screen of the next start. Never rename these styles: Android remembers them by name over updates */
    private int opening() {
        switch (theme + " " + light) {
            case "charcoal day": return R.style.Opening_charcoal_day;
            case "charcoal auto": return R.style.Opening_charcoal_auto;
            case "rosewood night": return R.style.Opening_rosewood_night;
            case "rosewood day": return R.style.Opening_rosewood_day;
            case "rosewood auto": return R.style.Opening_rosewood_auto;
            case "gold night": return R.style.Opening_gold_night;
            case "gold day": return R.style.Opening_gold_day;
            case "gold auto": return R.style.Opening_gold_auto;
            default: return R.style.Opening_charcoal_night;
        }
    }

    boolean isDay(Context context) {
        if (!light.equals("auto")) return light.equals("day");
        int night = context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        return night != Configuration.UI_MODE_NIGHT_YES;
    }

    /** Call it on the main thread only */
    void show(Activity activity, WebView page) {
        int colour = activity.getColor(ground());
        Window window = activity.getWindow();
        window.setBackgroundDrawable(new ColorDrawable(colour));
        page.setBackgroundColor(colour);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(isDay(activity));
        bars.setAppearanceLightNavigationBars(isDay(activity));
        activity.getSplashScreen().setSplashScreenTheme(opening());
    }
}
