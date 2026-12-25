import { existsSync } from 'node:fs';
import type { ExpoConfig } from 'expo/config';

// Kommt aus dem eigenen Firebase-Projekt. Ohne die Datei baut die App trotzdem, nur ohne Push.
const FIREBASE = './google-services.json';

const config: ExpoConfig = {
  name: 'Wetterstation',
  slug: 'wetterstation',
  version: '1.1.0',
  orientation: 'portrait',
  icon: './assets/icon.png',
  android: {
    package: 'de.wetterstation.app',
    versionCode: 2,
    adaptiveIcon: {
      backgroundColor: '#2C5461',
      foregroundImage: './assets/icon-vordergrund.png',
      monochromeImage: './assets/icon-vordergrund.png',
    },
    googleServicesFile: existsSync(FIREBASE) ? FIREBASE : undefined,
  },
  plugins: [
    'expo-secure-store',
    ['expo-notifications', { icon: './assets/icon-benachrichtigung.png', color: '#2C5461', defaultChannel: 'empfehlung' }],
    // Im Heimnetz läuft der Server ohne HTTPS (http://192.168…). Android sperrt das sonst.
    ['expo-build-properties', { android: { usesCleartextTraffic: true } }],
  ],
};

export default config;
