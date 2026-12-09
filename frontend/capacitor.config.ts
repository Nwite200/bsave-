import type { CapacitorConfig } from '@capacitor/cli'

// Default: the compiled React app is bundled into the APK and loaded from
// Capacitor's secure local origin. Set CAP_SERVER_URL only for live-reload
// development; do not use it for the standalone QA or release APK.
const serverUrl = process.env.CAP_SERVER_URL?.trim()

const config: CapacitorConfig = {
  appId: 'ng.budgets.app',
  appName: 'Budget Save',
  webDir: 'dist/customer',
  ...(serverUrl ? {
    server: {
      url: serverUrl,
      cleartext: serverUrl.startsWith('http://'),
      errorPath: 'offline.html',
    },
  } : {}),
  android: {
    allowMixedContent: false,
    // QA release builds may opt into WebView debugging for R8 verification.
    // Production release builds must leave CAP_WEBVIEW_DEBUG unset.
    ...(process.env.CAP_WEBVIEW_DEBUG === 'true' ? { webContentsDebuggingEnabled: true } : {}),
  },
  plugins: {
    SplashScreen: {
      launchShowDuration: 500,
      launchAutoHide: true,
      backgroundColor: '#F7F9F7',
      androidSplashResourceName: 'splash',
      showSpinner: false,
      splashFullScreen: true,
      splashImmersive: true,
    },
    SystemBars: {
      style: 'LIGHT',
    },
  },
}

export default config
