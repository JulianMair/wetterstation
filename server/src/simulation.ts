// Schreibt einen erfundenen Messwertverlauf der letzten 4 Stunden in die Datenbank.
// Aufruf: node src/simulation.ts <szenario>
import { Datenbank } from "./datenbank.ts";
import type { Messwert } from "./regeln.ts";

const MINUTE = 60_000;
const DAUER = 240 * MINUTE;
const ABSTAND = 10 * MINUTE;

/** temperatur = Endwert jetzt, druckProStunde = Änderung in hPa pro Stunde */
export const SZENARIEN: Record<string, { temperatur: number; druckProStunde: number }> = {
  frost: { temperatur: -4, druckProStunde: 0 },
  herbst: { temperatur: 9, druckProStunde: 0.2 },
  regen: { temperatur: 14, druckProStunde: -1.5 },
  sommer: { temperatur: 27, druckProStunde: 0.1 },
};

export function erzeugeVerlauf(name: string, jetzt: number): Messwert[] {
  const { temperatur, druckProStunde } = SZENARIEN[name]!;
  const werte: Messwert[] = [];
  for (let alter = DAUER; alter >= 0; alter -= ABSTAND) {
    const stunden = alter / (60 * MINUTE);
    werte.push({
      temperatur: temperatur - stunden * 0.3,
      luftdruck: 1005 - stunden * druckProStunde,
      gemessenAm: jetzt - alter,
    });
  }
  return werte;
}

if (import.meta.main) {
  const name = process.argv[2] ?? "";
  if (name !== "aus" && !Object.hasOwn(SZENARIEN, name)) {
    console.error(`Szenario angeben: ${Object.keys(SZENARIEN).join(", ")} oder aus`);
    process.exit(1);
  }
  const db = new Datenbank(process.env.DATENBANK_PFAD || "wetter.db");
  try {
    const jetzt = Date.now();
    if (name === "aus") {
      db.ersetzeSimulation([]);
      console.log("Simulierte Werte gelöscht.");
    } else if (db.hatEchteWerteSeit(jetzt - DAUER)) {
      console.error("Abgebrochen: In den letzten 4 Stunden kamen echte Messwerte an.");
      process.exitCode = 1;
    } else {
      const werte = erzeugeVerlauf(name, jetzt);
      db.ersetzeSimulation(werte);
      console.log(`Szenario "${name}": ${werte.length} Werte geschrieben.`);
    }
  } finally {
    db.schliesse();
  }
}
