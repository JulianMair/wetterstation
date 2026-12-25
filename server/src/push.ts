// Entscheidet, wann welches Gerät seine tägliche Empfehlung bekommt.
import type { Datenbank } from "./datenbank.ts";
import type { Nachricht, Sender } from "./firebase.ts";
import type { Empfehlung } from "./regeln.ts";

/** War der Server zur gewünschten Uhrzeit aus, holt er die Nachricht so viele Minuten lang nach. */
const NACHHOLZEIT = 60;

export interface Ortszeit {
  datum: string; // JJJJ-MM-TT
  minuten: number; // seit Mitternacht
}

export function ortszeit(zeitpunkt: number, zeitzone: string): Ortszeit {
  const teile = new Intl.DateTimeFormat("sv-SE", {
    timeZone: zeitzone,
    dateStyle: "short",
    timeStyle: "short",
  }).format(zeitpunkt);
  const [datum, uhrzeit] = teile.split(" ") as [string, string];
  return { datum, minuten: alsMinuten(uhrzeit) };
}

export function alsMinuten(uhrzeit: string): number {
  const [stunden, minuten] = uhrzeit.split(":").map(Number) as [number, number];
  return stunden * 60 + minuten;
}

const TREND = {
  fallend: "Luftdruck fällt",
  steigend: "Luftdruck steigt",
  gleichbleibend: "Luftdruck gleichbleibend",
  unbekannt: "",
};

export function alsNachricht(e: Empfehlung): Nachricht {
  if (e.status !== "ok" || e.empfehlung === null || e.temperatur === null) {
    return { titel: "Keine Empfehlung möglich", text: "Es gibt keine aktuellen Messwerte. Läuft die Wetterstation?" };
  }
  const temperatur = `${e.temperatur.toLocaleString("de-DE")} °C`;
  return { titel: e.empfehlung, text: [temperatur, TREND[e.drucktrend]].filter(Boolean).join(", ") };
}

/** Wird regelmäßig aufgerufen und schickt jedem Gerät höchstens eine Nachricht pro Tag. */
export async function sendeFaellige(
  db: Datenbank,
  sende: Sender,
  empfehlung: () => Empfehlung,
  jetzt: Ortszeit,
): Promise<void> {
  for (const geraet of db.pushGeraete()) {
    const verspaetung = jetzt.minuten - alsMinuten(geraet.uhrzeit);
    if (geraet.zuletztAm === jetzt.datum || verspaetung < 0 || verspaetung > NACHHOLZEIT) continue;
    try {
      const ergebnis = await sende(geraet.token, alsNachricht(empfehlung()));
      if (ergebnis === "ungueltig") db.entfernePushGeraet(geraet.token);
      else db.merkeVersand(geraet.token, jetzt.datum);
    } catch (fehler) {
      // Beim nächsten Durchlauf folgt ein neuer Versuch.
      console.error("Push fehlgeschlagen:", fehler);
    }
  }
}
