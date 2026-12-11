import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.readease.app',
  appName: 'ReadEase',
  webDir: 'dist',
  android: { allowMixedContent: false },
  plugins: {
    SplashScreen: { launchAutoHide: false, backgroundColor: '#0146b9', showSpinner: false },
    StatusBar: { overlaysWebView: false },
  },
};

export default config;
