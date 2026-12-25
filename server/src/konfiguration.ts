export interface Konfiguration {
  port: number;
  datenbankPfad: string;
  stationSchluessel: string;
  leseSchluessel: string;
  /** Ab diesem Alter (ms) gilt der letzte Messwert als veraltet. */
  maxAlter: number;
  /** Zeitzone für die Uhrzeit der täglichen Nachricht. */
  zeitzone: string;
  /** Dienstkonto-Schlüssel aus Firebase. Fehlt die Datei, ist Push ausgeschaltet. */
  firebaseDatei: string;
}

export function ladeKonfiguration(env: NodeJS.ProcessEnv = process.env): Konfiguration {
  const stationSchluessel = schluessel(env, "STATION_SCHLUESSEL");
  const leseSchluessel = schluessel(env, "LESE_SCHLUESSEL");
  if (stationSchluessel === leseSchluessel) {
    throw new Error("STATION_SCHLUESSEL und LESE_SCHLUESSEL müssen verschieden sein.");
  }
  return {
    port: positiveZahl(env, "PORT", 3000),
    datenbankPfad: env.DATENBANK_PFAD || "wetter.db",
    stationSchluessel,
    leseSchluessel,
    maxAlter: positiveZahl(env, "MAX_ALTER_MINUTEN", 30) * 60_000,
    zeitzone: env.ZEITZONE || "Europe/Berlin",
    firebaseDatei: env.FIREBASE_DATEI || "firebase.json",
  };
}

function schluessel(env: NodeJS.ProcessEnv, name: string): string {
  const wert = env[name] ?? "";
  if (wert.length < 32) {
    throw new Error(`${name} fehlt oder ist kürzer als 32 Zeichen. Erzeugen mit: openssl rand -hex 32`);
  }
  return wert;
}

function positiveZahl(env: NodeJS.ProcessEnv, name: string, standard: number): number {
  const wert = env[name] ? Number(env[name]) : standard;
  if (!Number.isFinite(wert) || wert <= 0) throw new Error(`${name} muss eine positive Zahl sein.`);
  return wert;
}
