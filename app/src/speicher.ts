// Verschlüsselter Speicher auf dem Handy (Android Keystore).
import * as SecureStore from 'expo-secure-store';

import type { Einstellungen, Empfehlung } from './api';

export interface PushEinstellung {
  aktiv: boolean;
  uhrzeit: string; // HH:MM
}

async function lies<T>(name: string): Promise<T | null> {
  try {
    const text = await SecureStore.getItemAsync(name);
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    // Nach einer Wiederherstellung auf ein neues Handy sind alte Werte nicht mehr lesbar.
    return null;
  }
}

const schreibe = (name: string, wert: object) => SecureStore.setItemAsync(name, JSON.stringify(wert));

export const ladeEinstellungen = () => lies<Einstellungen>('einstellungen');
export const speichereEinstellungen = (wert: Einstellungen) => schreibe('einstellungen', wert);

/** Letzte Antwort des Servers, damit die App auch ohne Verbindung etwas zeigen kann. */
export const ladeLetzte = () => lies<Empfehlung>('letzte_empfehlung');
export const speichereLetzte = (wert: Empfehlung) => schreibe('letzte_empfehlung', wert);

export const ladePush = async (): Promise<PushEinstellung> =>
  (await lies<PushEinstellung>('push')) ?? { aktiv: false, uhrzeit: '07:00' };
export const speicherePush = (wert: PushEinstellung) => schreibe('push', wert);
