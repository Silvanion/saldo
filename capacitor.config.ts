import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.saldo.app',
  appName: 'Saldo',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    StatusBar: {
      overlaysWebView: false,
    },
    LocalNotifications: {
      smallIcon: 'ic_stat_saldo',
    },
    Keyboard: {
      resizeOnFullScreen: true,
    },
  },
};

export default config;
