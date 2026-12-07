import type { CapacitorConfig } from '@capacitor/cli'

// Android dev talks to the Vite dev server through `adb reverse`, so the
// WebView origin stays `localhost` and Laravel's session cookie domain matches.
// For a signed release, set CAP_SERVER_URL to the production HTTPS origin.
const serverUrl = process.env.CAP_SERVER_URL || 'http://localhost:5180'

const config: CapacitorConfig = {
  appId: 'ng.budgets.app',
  appName: 'Budget S',
  webDir: 'dist',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    errorPath: 'offline.html',
  },
  android: {
    allowMixedContent: false,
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
    StatusBar: {
      style: 'LIGHT',
      backgroundColor: '#F7F9F7',
    },
  },
}

export default config
