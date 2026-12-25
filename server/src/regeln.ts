// Kleidungsregeln: reine Funktionen ohne Datenbank und Netzwerk, damit sie leicht testbar sind.

export interface Messwert {
  temperatur: number; // °C
  luftdruck: number; // hPa, am Standort gemessen (nicht auf Meereshöhe umgerechnet)
  gemessenAm: number; // Unix-Zeit in Millisekunden
}

export type Drucktrend = "steigend" | "gleichbleibend" | "fallend" | "unbekannt";

const MINUTE = 60_000;

/** Ab dieser Änderung (hPa) innerhalb des Zeitraums gilt der Druck als steigend oder fallend. */
export const TREND_SCHWELLE = 2;
export const TREND_ZEITRAUM = 180 * MINUTE;
/** So weit darf der Vergleichswert vom Zeitpunkt "vor 3 Stunden" abweichen. */
export const TREND_TOLERANZ = 30 * MINUTE;

/** Obergrenzen in °C, aufsteigend sortiert. Es gilt der erste Eintrag, unter dessen Grenze die Temperatur liegt. */
const KLEIDUNG = [
  { unter: 5, text: "Winterjacke" },
  { unter: 12, text: "Übergangsjacke" },
  { unter: 18, text: "Pullover" },
  { unter: Infinity, text: "T-Shirt" },
];

const runden = (wert: number) => Math.round(wert * 10) / 10;

export function kleidungFuer(temperatur: number): string {
  return KLEIDUNG.find((stufe) => temperatur < stufe.unter)!.text;
}

/** Druckänderung in hPa gegenüber vor 3 Stunden, oder null, wenn es dafür keinen Vergleichswert gibt. */
export function druckaenderung(aktuell: Messwert, verlauf: Messwert[]): number | null {
  const ziel = aktuell.gemessenAm - TREND_ZEITRAUM;
  let naechster: Messwert | null = null;
  for (const wert of verlauf) {
    const abstand = Math.abs(wert.gemessenAm - ziel);
    if (abstand > TREND_TOLERANZ) continue;
    if (!naechster || abstand < Math.abs(naechster.gemessenAm - ziel)) naechster = wert;
  }
  return naechster ? runden(aktuell.luftdruck - naechster.luftdruck) : null;
}

export function trendFuer(aenderung: number | null): Drucktrend {
  if (aenderung === null) return "unbekannt";
  if (aenderung <= -TREND_SCHWELLE) return "fallend";
  if (aenderung >= TREND_SCHWELLE) return "steigend";
  return "gleichbleibend";
}

export interface Empfehlung {
  status: "ok" | "veraltet" | "keine_daten";
  empfehlung: string | null;
  temperatur: number | null;
  luftdruck: number | null;
  druckaenderung3h: number | null;
  drucktrend: Drucktrend;
  regenschutz: boolean;
  gemessenAm: string | null;
}

/**
 * Bewertet den neuesten Messwert. Ist er älter als maxAlter, werden die Werte mit Zeitpunkt
 * zurückgegeben, aber keine Empfehlung, weil sich das Wetter inzwischen geändert haben kann.
 */
export function bewerte(verlauf: Messwert[], jetzt: number, maxAlter: number): Empfehlung {
  const aktuell = verlauf.reduce<Messwert | null>(
    (neuester, wert) => (!neuester || wert.gemessenAm > neuester.gemessenAm ? wert : neuester),
    null,
  );
  if (!aktuell) {
    return {
      status: "keine_daten",
      empfehlung: null,
      temperatur: null,
      luftdruck: null,
      druckaenderung3h: null,
      drucktrend: "unbekannt",
      regenschutz: false,
      gemessenAm: null,
    };
  }

  const veraltet = jetzt - aktuell.gemessenAm > maxAlter;
  const aenderung = druckaenderung(aktuell, verlauf);
  const drucktrend = trendFuer(aenderung);
  const regenschutz = !veraltet && drucktrend === "fallend";
  const kleidung = kleidungFuer(aktuell.temperatur);

  return {
    status: veraltet ? "veraltet" : "ok",
    empfehlung: veraltet ? null : regenschutz ? `${kleidung} und Regenschutz` : kleidung,
    temperatur: runden(aktuell.temperatur),
    luftdruck: runden(aktuell.luftdruck),
    druckaenderung3h: aenderung,
    drucktrend,
    regenschutz,
    gemessenAm: new Date(aktuell.gemessenAm).toISOString(),
  };
}
