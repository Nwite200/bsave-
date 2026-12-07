package ng.budgets.app;

import android.content.pm.ApplicationInfo;
import android.os.Bundle;
import android.view.WindowManager;
import android.webkit.CookieManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        // Production/QA release builds block screenshots and screen recording of
        // financial screens. Debug builds remain screenshot-friendly for QA.
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) == 0) {
            getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
        }
        // The bundled app runs at https://localhost and the staging API lives
        // on a different HTTPS host. Allow its secure session cookie to be sent
        // on credentialed cross-origin API requests.
        CookieManager.getInstance().setAcceptThirdPartyCookies(getBridge().getWebView(), true);
    }

    @Override
    public void onPause() {
        super.onPause();
        // Android persists WebView cookies asynchronously. Flush explicitly so a
        // process death cannot discard the HttpOnly Sanctum session cookie.
        CookieManager.getInstance().flush();
    }
}
