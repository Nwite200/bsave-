package ng.budgets.app;

import android.os.Bundle;
import android.webkit.CookieManager;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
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
