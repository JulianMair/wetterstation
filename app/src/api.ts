export interface Einstellungen {
  adresse: string; // z. B. http://192.168.1.50:3000, ohne Schrägstrich am Ende
  schluessel: string; // LESE_SCHLUESSEL des Servers
}

/** Antwort von GET /api/empfehlung, siehe server/src/regeln.ts */
export interface Empfehlung {
  status: 'ok' | 'veraltet' | 'keine_daten';
  empfehlung: string | null;
  temperatur: number | null;
  luftdruck: number | null;
  druckaenderung3h: number | null;
  drucktrend: 'steigend' | 'gleichbleibend' | 'fallend' | 'unbekannt';
  regenschutz: boolean;
  gemessenAm: string | null;
}

/** Fehler mit einem Text, den die App direkt anzeigen kann. */
export class ApiFehler extends Error {}

const ZEITLIMIT = 10_000;

export function holeEmpfehlung(einstellungen: Einstellungen): Promise<Empfehlung> {
  return anfrage(einstellungen, 'GET', '/api/empfehlung');
}

export async function meldePushAn(einstellungen: Einstellungen, token: string, uhrzeit: string): Promise<void> {
  await anfrage(einstellungen, 'PUT', '/api/push', { token, uhrzeit });
}

export async function meldePushAb(einstellungen: Einstellungen, token: string): Promise<void> {
  await anfrage(einstellungen, 'DELETE', '/api/push', { token });
}

export async function sendeTestnachricht(einstellungen: Einstellungen, token: string): Promise<void> {
  await anfrage(einstellungen, 'POST', '/api/push/test', { token });
}

async function anfrage<T>({ adresse, schluessel }: Einstellungen, method: string, pfad: string, daten?: object): Promise<T> {
  const abbruch = new AbortController();
  const uhr = setTimeout(() => abbruch.abort(), ZEITLIMIT);
  let antwort: Response;
  let inhalt: unknown;
  try {
    antwort = await fetch(adresse + pfad, {
      method,
      headers: { Authorization: `Bearer ${schluessel}`, ...(daten && { 'Content-Type': 'application/json' }) },
      body: daten && JSON.stringify(daten),
      signal: abbruch.signal,
    });
    inhalt = await antwort.json().catch(() => null);
  } catch {
    throw new ApiFehler('Der Server ist nicht erreichbar.');
  } finally {
    clearTimeout(uhr);
  }

  if (antwort.status === 401) throw new ApiFehler('Der Server lehnt den Lese-Schlüssel ab.');
  const objekt = typeof inhalt === 'object' && inhalt !== null ? (inhalt as Record<string, unknown>) : null;
  if (!antwort.ok || !objekt) {
    const grund = typeof objekt?.fehler === 'string' ? objekt.fehler : null;
    throw new ApiFehler(grund ?? 'Unter dieser Adresse antwortet keine Wetterstation.');
  }
  return inhalt as T;
}
