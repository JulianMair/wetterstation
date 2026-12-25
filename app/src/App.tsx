import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { meldePushAn, type Einstellungen } from './api';
import EinstellungenSeite from './EinstellungenSeite';
import { holePushToken } from './push';
import { ladeEinstellungen, ladePush } from './speicher';
import Startseite from './Startseite';

export default function App() {
  const [geladen, setGeladen] = useState(false);
  const [einstellungen, setEinstellungen] = useState<Einstellungen | null>(null);
  const [bearbeiten, setBearbeiten] = useState(false);

  useEffect(() => {
    ladeEinstellungen().then((wert) => {
      setEinstellungen(wert);
      setGeladen(true);
      if (wert) erneuerePush(wert);
    });
  }, []);

  return (
    <SafeAreaProvider>
      {!geladen ? (
        <View style={{ flex: 1, backgroundColor: '#41474D' }} />
      ) : !einstellungen || bearbeiten ? (
        <EinstellungenSeite
          vorhanden={einstellungen}
          onGespeichert={(wert) => {
            setEinstellungen(wert);
            erneuerePush(wert);
          }}
          onSchliessen={() => setBearbeiten(false)}
        />
      ) : (
        <Startseite einstellungen={einstellungen} onEinstellungen={() => setBearbeiten(true)} />
      )}
      <StatusBar style={einstellungen && !bearbeiten ? 'light' : 'dark'} />
    </SafeAreaProvider>
  );
}

/** Firebase kann die Adresse des Handys jederzeit ändern, deshalb bei jedem Start und nach jedem Serverwechsel neu melden. */
async function erneuerePush(einstellungen: Einstellungen) {
  try {
    const push = await ladePush();
    if (push.aktiv) await meldePushAn(einstellungen, await holePushToken(), push.uhrzeit);
  } catch {
    // Ohne Verbindung klappt es beim nächsten Start.
  }
}
