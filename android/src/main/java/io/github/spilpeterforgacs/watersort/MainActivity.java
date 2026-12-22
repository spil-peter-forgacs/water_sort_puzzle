package io.github.spilpeterforgacs.watersort;

import android.app.Activity;
import android.graphics.Color;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowInsets;
import android.webkit.WebView;
import android.widget.FrameLayout;

/** Shows the bundled game in a full-size WebView. */
public class MainActivity extends Activity {
    private static final String CLOSE_DIALOG =
        "(() => { const d = document.querySelector('dialog[open]'); if (d) d.close(); return !!d; })()";

    private WebView web;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.TRANSPARENT);
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true); // saved progress
        web.getSettings().setTextZoom(100);

        FrameLayout frame = new FrameLayout(this);
        frame.setBackgroundColor(getColor(R.color.background));
        frame.addView(web);
        if (Build.VERSION.SDK_INT >= 35) {
            // Apps draw behind the system bars from Android 15 on; keep the game clear of them.
            frame.setOnApplyWindowInsetsListener((view, insets) -> {
                Insets bars = insets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsets.CONSUMED;
            });
        }
        setContentView(frame);
        web.loadUrl("file:///android_asset/index.html");
    }

    /** Back closes an open menu first, then leaves the game. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript(CLOSE_DIALOG, closed -> {
            if (!"true".equals(closed)) finish();
        });
    }

    @Override
    protected void onPause() {
        web.onPause();
        super.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        web.onResume();
    }

    @Override
    protected void onDestroy() {
        web.destroy();
        super.onDestroy();
    }
}
