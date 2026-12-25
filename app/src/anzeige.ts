// Reine Funktionen für Texte und Farben der Startseite.
import type { Empfehlung } from './api';

const MINUTE = 60_000;
/** Wie auf dem Server: Danach gilt ein Messwert als veraltet. */
const MAX_ALTER = 30 * MINUTE;

/** Der Hintergrund zeigt die Temperatur: von Nachtblau bei Frost bis Ziegelrot im Sommer. */
export function hintergrund(temperatur: number | null): string {
  if (temperatur === null) return '#41474D';
  if (temperatur < 5) return '#22406B';
  if (temperatur < 12) return '#2C5461';
  if (temperatur < 18) return '#5A5A2B';
  return '#A3431F';
}

export function zahl(wert: number): string {
  return wert.toFixed(1).replace('.', ',').replace('-', '−');
}

export const TREND: Record<Empfehlung['drucktrend'], string> = {
  fallend: 'fällt',
  steigend: 'steigt',
  gleichbleibend: 'gleichbleibend',
  unbekannt: 'Trend noch unbekannt',
};

/** Die Empfehlung, solange der Messwert frisch ist. Auch eine gespeicherte Antwort veraltet. */
export function gueltigeEmpfehlung(daten: Empfehlung, jetzt: number): string | null {
  if (daten.status !== 'ok' || !daten.gemessenAm) return null;
  return jetzt - Date.parse(daten.gemessenAm) <= MAX_ALTER ? daten.empfehlung : null;
}

export function messzeitpunkt(gemessenAm: string, jetzt: number): string {
  const zeit = new Date(gemessenAm);
  const zwei = (n: number) => String(n).padStart(2, '0');
  const uhrzeit = `${zwei(zeit.getHours())}:${zwei(zeit.getMinutes())} Uhr`;
  const minuten = Math.max(0, Math.round((jetzt - zeit.getTime()) / MINUTE));
  if (minuten < 1) return `${uhrzeit}, gerade eben`;
  if (minuten < 60) return `${uhrzeit}, vor ${minuten} Min.`;
  if (new Date(jetzt).toDateString() === zeit.toDateString()) return uhrzeit;
  return `${zeit.getDate()}.${zeit.getMonth() + 1}., ${uhrzeit}`;
}

/** Verschiebt eine Uhrzeit (HH:MM) um Minuten, über Mitternacht hinweg. */
export function verschiebe(uhrzeit: string, um: number): string {
  const [h, m] = uhrzeit.split(':').map(Number) as [number, number];
  const minuten = (h * 60 + m + um + 1440) % 1440;
  return `${String(Math.floor(minuten / 60)).padStart(2, '0')}:${String(minuten % 60).padStart(2, '0')}`;
}
