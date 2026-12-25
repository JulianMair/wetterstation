import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { gueltigeEmpfehlung, hintergrund, messzeitpunkt, TREND, zahl } from './anzeige';
import { ApiFehler, holeEmpfehlung, type Einstellungen, type Empfehlung } from './api';
import { ladeLetzte, speichereLetzte } from './speicher';

interface Props {
  einstellungen: Einstellungen;
  onEinstellungen: () => void;
}

export default function Startseite({ einstellungen, onEinstellungen }: Props) {
  const rand = useSafeAreaInsets();
  const [daten, setDaten] = useState<Empfehlung | null>(null);
  const [fehler, setFehler] = useState<string | null>(null);
  const [laedt, setLaedt] = useState(false);
  const [jetzt, setJetzt] = useState(Date.now());

  const frage = useCallback(async () => {
    setLaedt(true);
    try {
      const antwort = await holeEmpfehlung(einstellungen);
      setDaten(antwort);
      setFehler(null);
      speichereLetzte(antwort).catch(() => {});
    } catch (e) {
      setFehler(e instanceof ApiFehler ? e.message : 'Die Abfrage ist fehlgeschlagen.');
    } finally {
      setJetzt(Date.now());
      setLaedt(false);
    }
  }, [einstellungen]);

  // Beim Öffnen und bei jeder Rückkehr in die App neu abfragen.
  useEffect(() => {
    ladeLetzte().then((letzte) => setDaten((aktuell) => aktuell ?? letzte));
    frage();
    const abo = AppState.addEventListener('change', (zustand) => {
      if (zustand === 'active') frage();
    });
    return () => abo.remove();
  }, [frage]);

  // Damit "vor 4 Min." mitläuft und eine alte Empfehlung verschwindet.
  useEffect(() => {
    const uhr = setInterval(() => setJetzt(Date.now()), 30_000);
    return () => clearInterval(uhr);
  }, []);

  const temperatur = daten?.temperatur ?? null;
  const farbe = hintergrund(temperatur);

  return (
    <View style={[stil.seite, { backgroundColor: farbe, paddingTop: rand.top + 12, paddingBottom: rand.bottom + 20 }]}>
      <View style={stil.kopf}>
        <Pressable onPress={onEinstellungen} hitSlop={12} accessibilityRole="button">
          <Text style={stil.link}>Einstellungen</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={stil.mitte} showsVerticalScrollIndicator={false}>
        {temperatur !== null && (
          <Text style={stil.temperatur} maxFontSizeMultiplier={1.2}>
            {zahl(temperatur)}°
          </Text>
        )}
        <Text style={stil.empfehlung} accessibilityLiveRegion="polite">
          {hauptzeile(daten, jetzt, laedt)}
        </Text>

        {daten?.luftdruck != null && daten.gemessenAm && (
          <View style={stil.werte}>
            <Zeile name="Luftdruck" wert={`${zahl(daten.luftdruck)} hPa`} zusatz={TREND[daten.drucktrend]} />
            <Zeile name="Gemessen" wert={messzeitpunkt(daten.gemessenAm, jetzt)} />
          </View>
        )}
      </ScrollView>

      {fehler && (
        <Text style={stil.fehler} accessibilityRole="alert">
          {fehler}
          {daten ? ' Du siehst den letzten bekannten Stand.' : ''}
        </Text>
      )}
      <Pressable
        onPress={frage}
        disabled={laedt}
        accessibilityRole="button"
        accessibilityState={{ busy: laedt }}
        style={({ pressed }) => [stil.knopf, pressed && stil.gedrueckt]}
      >
        {laedt ? (
          <ActivityIndicator color={farbe} />
        ) : (
          <Text style={[stil.knopfText, { color: farbe }]}>Was soll ich anziehen?</Text>
        )}
      </Pressable>
    </View>
  );
}

function hauptzeile(daten: Empfehlung | null, jetzt: number, laedt: boolean): string {
  if (!daten) return laedt ? 'Einen Moment …' : 'Noch keine Empfehlung';
  if (daten.status === 'keine_daten') return 'Die Station hat noch nichts gemessen';
  return gueltigeEmpfehlung(daten, jetzt) ?? 'Messwerte zu alt für eine Empfehlung';
}

function Zeile({ name, wert, zusatz }: { name: string; wert: string; zusatz?: string }) {
  return (
    <View style={stil.zeile}>
      <Text style={stil.zeileName}>{name}</Text>
      <View style={stil.zeileRechts}>
        <Text style={stil.zeileWert}>{wert}</Text>
        {zusatz && <Text style={stil.zeileName}>{zusatz}</Text>}
      </View>
    </View>
  );
}

const WEISS = '#FFFFFF';
const LEISE = 'rgba(255,255,255,0.8)';

const stil = StyleSheet.create({
  seite: { flex: 1, paddingHorizontal: 24 },
  kopf: { alignItems: 'flex-end' },
  link: { color: LEISE, fontSize: 16 },
  mitte: { flexGrow: 1, justifyContent: 'center', paddingVertical: 24 },
  temperatur: { color: WEISS, fontSize: 104, lineHeight: 116, fontWeight: '200', letterSpacing: -4, marginLeft: -4 },
  empfehlung: { color: WEISS, fontSize: 36, lineHeight: 42, fontWeight: '700', marginTop: 8 },
  werte: { marginTop: 36, borderTopWidth: StyleSheet.hairlineWidth, borderColor: LEISE },
  zeile: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: LEISE,
  },
  zeileName: { color: LEISE, fontSize: 16 },
  zeileRechts: { flexShrink: 1, alignItems: 'flex-end' },
  zeileWert: { color: WEISS, fontSize: 16, fontWeight: '600', textAlign: 'right' },
  fehler: { color: WEISS, fontSize: 15, lineHeight: 21, marginBottom: 14 },
  knopf: { backgroundColor: WEISS, borderRadius: 14, minHeight: 56, alignItems: 'center', justifyContent: 'center', padding: 14 },
  gedrueckt: { opacity: 0.85 },
  knopfText: { fontSize: 18, fontWeight: '700' },
});
