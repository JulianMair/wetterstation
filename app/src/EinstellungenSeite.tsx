import { type ReactNode, useEffect, useState } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { verschiebe } from './anzeige';
import { ApiFehler, type Einstellungen, holeEmpfehlung, meldePushAb, meldePushAn, sendeTestnachricht } from './api';
import { holePushToken } from './push';
import { ladePush, type PushEinstellung, speichereEinstellungen, speicherePush } from './speicher';

interface Props {
  vorhanden: Einstellungen | null;
  onGespeichert: (wert: Einstellungen) => void;
  onSchliessen: () => void;
}

interface Meldung {
  text: string;
  fehler: boolean;
}

export default function EinstellungenSeite({ vorhanden, onGespeichert, onSchliessen }: Props) {
  const rand = useSafeAreaInsets();
  const [adresse, setAdresse] = useState(vorhanden?.adresse ?? '');
  const [schluessel, setSchluessel] = useState(vorhanden?.schluessel ?? '');
  const [laedt, setLaedt] = useState(false);
  const [meldung, setMeldung] = useState<Meldung | null>(null);

  useEffect(() => {
    if (!vorhanden) return;
    const abo = BackHandler.addEventListener('hardwareBackPress', () => {
      onSchliessen();
      return true;
    });
    return () => abo.remove();
  }, [vorhanden, onSchliessen]);

  async function verbinden() {
    const neu = { adresse: adresse.trim().replace(/\/+$/, ''), schluessel: schluessel.trim() };
    if (!/^https?:\/\/[^\s/]+$/i.test(neu.adresse)) {
      setMeldung({ text: 'Die Adresse muss so aussehen: http://192.168.1.50:3000', fehler: true });
      return;
    }
    if (!neu.schluessel) {
      setMeldung({ text: 'Der Lese-Schlüssel fehlt.', fehler: true });
      return;
    }
    setLaedt(true);
    setMeldung(null);
    try {
      await holeEmpfehlung(neu);
      await speichereEinstellungen(neu);
      onGespeichert(neu);
      onSchliessen();
    } catch (e) {
      setMeldung({ text: fehlertext(e), fehler: true });
    } finally {
      setLaedt(false);
    }
  }

  return (
    <KeyboardAvoidingView behavior="padding" style={stil.seite}>
      <ScrollView
        contentContainerStyle={{ padding: 24, paddingTop: rand.top + 12, paddingBottom: rand.bottom + 32 }}
        keyboardShouldPersistTaps="handled"
      >
        {vorhanden && (
          <Pressable onPress={onSchliessen} hitSlop={12} accessibilityRole="button">
            <Text style={stil.zurueck}>Zurück</Text>
          </Pressable>
        )}
        <Text style={stil.titel} accessibilityRole="header">
          {vorhanden ? 'Einstellungen' : 'Mit deiner Wetterstation verbinden'}
        </Text>

        <Feld name="Adresse des Servers">
          <TextInput
            style={stil.eingabe}
            value={adresse}
            onChangeText={setAdresse}
            placeholder="http://192.168.1.50:3000"
            placeholderTextColor={GRAU}
            accessibilityLabel="Adresse des Servers"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        </Feld>
        <Feld name="Lese-Schlüssel">
          <TextInput
            style={stil.eingabe}
            value={schluessel}
            onChangeText={setSchluessel}
            placeholder="LESE_SCHLUESSEL vom Server"
            placeholderTextColor={GRAU}
            accessibilityLabel="Lese-Schlüssel"
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
        </Feld>
        {meldung && <Hinweis {...meldung} />}
        <Knopf text={laedt ? 'Verbinde …' : vorhanden ? 'Prüfen und speichern' : 'Verbinden'} onPress={verbinden} aus={laedt} />

        {vorhanden && <PushBereich einstellungen={vorhanden} />}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function PushBereich({ einstellungen }: { einstellungen: Einstellungen }) {
  const [push, setPush] = useState<PushEinstellung | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [meldung, setMeldung] = useState<Meldung | null>(null);

  useEffect(() => {
    ladePush().then(setPush);
  }, []);

  async function ausfuehren(arbeit: (token: string) => Promise<string | null>) {
    setLaedt(true);
    setMeldung(null);
    try {
      const text = await arbeit(await holePushToken());
      if (text) setMeldung({ text, fehler: false });
    } catch (e) {
      setMeldung({ text: fehlertext(e), fehler: true });
    } finally {
      setLaedt(false);
    }
  }

  /** Erst wenn der Server zugestimmt hat, zeigt die App die neue Einstellung an. */
  const aendern = (neu: PushEinstellung) =>
    ausfuehren(async (token) => {
      if (neu.aktiv) await meldePushAn(einstellungen, token, neu.uhrzeit);
      else await meldePushAb(einstellungen, token);
      await speicherePush(neu);
      setPush(neu);
      return null;
    });

  if (!push) return null;
  return (
    <View style={stil.bereich}>
      <View style={stil.reihe}>
        <Text style={stil.bereichTitel}>Tägliche Nachricht</Text>
        <Switch
          value={push.aktiv}
          disabled={laedt}
          onValueChange={(aktiv) => aendern({ ...push, aktiv })}
          accessibilityLabel="Tägliche Nachricht"
          trackColor={{ true: AKZENT, false: '#C3C9CC' }}
          thumbColor="#FFFFFF"
        />
      </View>
      <Text style={stil.text}>Dein Server schickt dir jeden Tag die passende Kleidung aufs Handy.</Text>

      {push.aktiv && (
        <>
          <View style={[stil.reihe, { marginTop: 20 }]}>
            <Schritt text="−" name="15 Minuten früher" aus={laedt} onPress={() => aendern({ ...push, uhrzeit: verschiebe(push.uhrzeit, -15) })} />
            <Text style={stil.uhrzeit}>{push.uhrzeit} Uhr</Text>
            <Schritt text="+" name="15 Minuten später" aus={laedt} onPress={() => aendern({ ...push, uhrzeit: verschiebe(push.uhrzeit, 15) })} />
          </View>
          <Knopf
            text="Testnachricht senden"
            leise
            aus={laedt}
            onPress={() =>
              ausfuehren(async (token) => {
                await sendeTestnachricht(einstellungen, token);
                return 'Testnachricht ist unterwegs.';
              })
            }
          />
        </>
      )}
      {meldung && <Hinweis {...meldung} />}
    </View>
  );
}

const fehlertext = (e: unknown) => (e instanceof ApiFehler ? e.message : 'Das hat nicht geklappt.');

function Feld({ name, children }: { name: string; children: ReactNode }) {
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={stil.feldName}>{name}</Text>
      {children}
    </View>
  );
}

function Hinweis({ text, fehler }: Meldung) {
  return (
    <Text style={[stil.hinweis, { color: fehler ? '#A32020' : AKZENT }]} accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}

function Knopf({ text, onPress, aus, leise }: { text: string; onPress: () => void; aus: boolean; leise?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={aus}
      accessibilityRole="button"
      style={({ pressed }) => [stil.knopf, leise && stil.knopfLeise, (pressed || aus) && { opacity: 0.6 }]}
    >
      <Text style={[stil.knopfText, leise && { color: AKZENT }]}>{text}</Text>
    </Pressable>
  );
}

function Schritt({ text, name, onPress, aus }: { text: string; name: string; onPress: () => void; aus: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={aus}
      accessibilityRole="button"
      accessibilityLabel={name}
      style={({ pressed }) => [stil.schritt, (pressed || aus) && { opacity: 0.6 }]}
    >
      <Text style={stil.schrittText}>{text}</Text>
    </Pressable>
  );
}

const AKZENT = '#2C5461';
const DUNKEL = '#1C2528';
const GRAU = '#69767B';

const stil = StyleSheet.create({
  seite: { flex: 1, backgroundColor: '#F4F6F6' },
  zurueck: { color: AKZENT, fontSize: 16, fontWeight: '600', marginBottom: 20 },
  titel: { color: DUNKEL, fontSize: 28, lineHeight: 34, fontWeight: '700', marginBottom: 24 },
  feldName: { color: DUNKEL, fontSize: 15, fontWeight: '600', marginBottom: 6 },
  eingabe: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#A9B4B8',
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 50,
    fontSize: 16,
    color: DUNKEL,
  },
  hinweis: { fontSize: 15, lineHeight: 21, marginVertical: 10 },
  knopf: { backgroundColor: AKZENT, borderRadius: 14, minHeight: 54, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  knopfLeise: { backgroundColor: 'transparent', borderWidth: 1, borderColor: AKZENT, marginTop: 20 },
  knopfText: { color: '#FFFFFF', fontSize: 17, fontWeight: '700' },
  bereich: { marginTop: 36, paddingTop: 24, borderTopWidth: 1, borderColor: '#D5DBDD' },
  bereichTitel: { color: DUNKEL, fontSize: 19, fontWeight: '700' },
  text: { color: GRAU, fontSize: 15, lineHeight: 21, marginTop: 4 },
  reihe: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  uhrzeit: { color: DUNKEL, fontSize: 24, fontWeight: '600', fontVariant: ['tabular-nums'] },
  schritt: { width: 52, height: 48, borderRadius: 10, borderWidth: 1, borderColor: '#A9B4B8', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' },
  schrittText: { color: AKZENT, fontSize: 24, lineHeight: 28, fontWeight: '600' },
});
