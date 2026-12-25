import * as Notifications from 'expo-notifications';

import { ApiFehler } from './api';

/** Muss zum Kanal passen, den der Server verwendet (server/src/firebase.ts). */
const KANAL = 'empfehlung';

// Auch anzeigen, wenn die App gerade offen ist.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

/** Fragt bei Bedarf nach der Erlaubnis und liefert die Firebase-Adresse dieses Handys. */
export async function holePushToken(): Promise<string> {
  // Android 13 und neuer fragt erst nach der Erlaubnis, wenn es einen Kanal gibt.
  await Notifications.setNotificationChannelAsync(KANAL, {
    name: 'Tägliche Empfehlung',
    importance: Notifications.AndroidImportance.HIGH,
  });
  let erlaubnis = await Notifications.getPermissionsAsync();
  if (!erlaubnis.granted) erlaubnis = await Notifications.requestPermissionsAsync();
  if (!erlaubnis.granted) {
    throw new ApiFehler('Benachrichtigungen sind für diese App in den Android-Einstellungen ausgeschaltet.');
  }
  try {
    const token = await Notifications.getDevicePushTokenAsync();
    return token.data as string;
  } catch {
    throw new ApiFehler('Diese App-Version enthält keine Firebase-Daten (google-services.json fehlt beim Bauen).');
  }
}
