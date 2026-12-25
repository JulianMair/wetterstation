import { DatabaseSync } from "node:sqlite";
import type { Messwert } from "./regeln.ts";

export interface PushGeraet {
  token: string;
  uhrzeit: string; // HH:MM in der Zeitzone des Servers
  zuletztAm: string | null; // Datum der letzten Nachricht, JJJJ-MM-TT
}

export class Datenbank {
  #db: DatabaseSync;

  constructor(pfad: string) {
    this.#db = new DatabaseSync(pfad);
    // busy_timeout: Simulation und Server greifen als zwei Prozesse auf dieselbe Datei zu.
    this.#db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS messwerte (
        id          INTEGER PRIMARY KEY,
        gemessen_am INTEGER NOT NULL,
        temperatur  REAL    NOT NULL,
        luftdruck   REAL    NOT NULL,
        simuliert   INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE INDEX IF NOT EXISTS idx_messwerte_zeit ON messwerte (gemessen_am);
      CREATE TABLE IF NOT EXISTS push_geraete (
        token       TEXT PRIMARY KEY,
        uhrzeit     TEXT NOT NULL,
        zuletzt_am  TEXT
      ) STRICT;
    `);
  }

  /** Speichert einen echten Messwert. Simulierte Werte fliegen raus, sie würden den Drucktrend verfälschen. */
  speichere(wert: Messwert): void {
    this.#transaktion(() => {
      this.#db.exec("DELETE FROM messwerte WHERE simuliert = 1");
      this.#einfuegen(wert, false);
    });
  }

  /** Ersetzt alle bisherigen simulierten Werte. Eine leere Liste beendet die Simulation. */
  ersetzeSimulation(werte: Messwert[]): void {
    this.#transaktion(() => {
      this.#db.exec("DELETE FROM messwerte WHERE simuliert = 1");
      for (const wert of werte) this.#einfuegen(wert, true);
    });
  }

  hatEchteWerteSeit(zeitpunkt: number): boolean {
    return (
      this.#db
        .prepare("SELECT 1 FROM messwerte WHERE simuliert = 0 AND gemessen_am >= ? LIMIT 1")
        .get(zeitpunkt) !== undefined
    );
  }

  /** Alle Werte ab dem Zeitpunkt, älteste zuerst. */
  seit(zeitpunkt: number): Messwert[] {
    return this.#db
      .prepare(
        `SELECT temperatur, luftdruck, gemessen_am AS gemessenAm
         FROM messwerte WHERE gemessen_am >= ? ORDER BY gemessen_am`,
      )
      .all(zeitpunkt) as unknown as Messwert[];
  }

  neuesterZeitpunkt(): number | null {
    const zeile = this.#db.prepare("SELECT max(gemessen_am) AS zeit FROM messwerte").get();
    return (zeile?.zeit as number | null | undefined) ?? null;
  }

  pushGeraete(): PushGeraet[] {
    return this.#db
      .prepare("SELECT token, uhrzeit, zuletzt_am AS zuletztAm FROM push_geraete")
      .all() as unknown as PushGeraet[];
  }

  speicherePushGeraet({ token, uhrzeit, zuletztAm }: PushGeraet): void {
    this.#db
      .prepare(
        `INSERT INTO push_geraete (token, uhrzeit, zuletzt_am) VALUES (?, ?, ?)
         ON CONFLICT (token) DO UPDATE SET uhrzeit = excluded.uhrzeit, zuletzt_am = excluded.zuletzt_am`,
      )
      .run(token, uhrzeit, zuletztAm);
  }

  entfernePushGeraet(token: string): void {
    this.#db.prepare("DELETE FROM push_geraete WHERE token = ?").run(token);
  }

  merkeVersand(token: string, datum: string): void {
    this.#db.prepare("UPDATE push_geraete SET zuletzt_am = ? WHERE token = ?").run(datum, token);
  }

  schliesse(): void {
    this.#db.close();
  }

  #einfuegen(wert: Messwert, simuliert: boolean): void {
    this.#db
      .prepare("INSERT INTO messwerte (gemessen_am, temperatur, luftdruck, simuliert) VALUES (?, ?, ?, ?)")
      .run(wert.gemessenAm, wert.temperatur, wert.luftdruck, simuliert ? 1 : 0);
  }

  #transaktion(arbeit: () => void): void {
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      arbeit();
      this.#db.exec("COMMIT");
    } catch (fehler) {
      this.#db.exec("ROLLBACK");
      throw fehler;
    }
  }
}
