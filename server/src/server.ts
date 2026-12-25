import { serve } from "@hono/node-server";
import { aktuelleEmpfehlung, erstelleApi } from "./api.ts";
import { Datenbank } from "./datenbank.ts";
import { ladeSender } from "./firebase.ts";
import { ladeKonfiguration } from "./konfiguration.ts";
import { ortszeit, sendeFaellige } from "./push.ts";

const konfig = ladeKonfiguration();
const db = oeffneDatenbank(konfig.datenbankPfad);
const sende = ladeSender(konfig.firebaseDatei);
console.log(sende ? "Push ist eingerichtet" : `Push ist aus: ${konfig.firebaseDatei} fehlt`);

if (sende) {
  let laeuft = false;
  setInterval(async () => {
    if (laeuft) return;
    laeuft = true;
    try {
      const jetzt = Date.now();
      await sendeFaellige(db, sende, () => aktuelleEmpfehlung(db, konfig.maxAlter, jetzt), ortszeit(jetzt, konfig.zeitzone));
    } catch (fehler) {
      console.error(fehler);
    } finally {
      laeuft = false;
    }
  }, 30_000);
}

const server = serve({ fetch: erstelleApi(db, konfig, sende).fetch, port: konfig.port }, ({ port }) =>
  console.log(`Wetterstation-API läuft auf Port ${port}`),
);

// Docker beendet Container mit SIGTERM.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => {
      db.schliesse();
      process.exit(0);
    });
  });
}

function oeffneDatenbank(pfad: string): Datenbank {
  try {
    return new Datenbank(pfad);
  } catch (fehler) {
    console.error(
      `Datenbank ${pfad} lässt sich nicht öffnen: ${(fehler as Error).message}\n` +
        `Darf der Benutzer ${process.getuid?.()}:${process.getgid?.()} in den Ordner schreiben?`,
    );
    process.exit(1);
  }
}
