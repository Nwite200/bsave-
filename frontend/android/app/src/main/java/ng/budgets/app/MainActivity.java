package ng.budgets.app;

import android.webkit.CookieManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onPause() {
        super.onPause();
        // Android persists WebView cookies asynchronously. Flush explicitly so a
        // process death cannot discard the HttpOnly Sanctum session cookie.
        CookieManager.getInstance().flush();
    }
}
