import { createHash, timingSafeEqual } from "node:crypto";
import { Hono, type HonoRequest, type MiddlewareHandler } from "hono";
import { bodyLimit } from "hono/body-limit";
import type { Datenbank } from "./datenbank.ts";
import type { Sender } from "./firebase.ts";
import type { Konfiguration } from "./konfiguration.ts";
import { alsMinuten, alsNachricht, ortszeit } from "./push.ts";
import { bewerte, type Empfehlung, TREND_TOLERANZ, TREND_ZEITRAUM } from "./regeln.ts";

const STUNDE = 3_600_000;
const UHRZEIT = /^([01]\d|2[0-3]):[0-5]\d$/;
const PUSH_FEHLT = "Push ist auf dem Server noch nicht eingerichtet (firebase.json fehlt).";

// Messbereich des BMP280 laut Datenblatt. Alles außerhalb ist ein Mess- oder Übertragungsfehler.
const TEMPERATUR = { min: -40, max: 85 };
const LUFTDRUCK = { min: 300, max: 1100 };

type ApiKonfiguration = Pick<Konfiguration, "stationSchluessel" | "leseSchluessel" | "maxAlter" | "zeitzone">;

export function aktuelleEmpfehlung(db: Datenbank, maxAlter: number, jetzt: number): Empfehlung {
  const neuester = db.neuesterZeitpunkt();
  const verlauf = neuester === null ? [] : db.seit(neuester - TREND_ZEITRAUM - TREND_TOLERANZ);
  return bewerte(verlauf, jetzt, maxAlter);
}

export function erstelleApi(
  db: Datenbank,
  konfig: ApiKonfiguration,
  sende: Sender | null = null,
  jetzt: () => number = Date.now,
): Hono {
  const api = new Hono();

  api.get("/health", (c) => c.json({ status: "ok" }));

  // Station -> Server. Die Zeit setzt der Server, der ESP32 braucht also keine eigene Uhr.
  const groesse = bodyLimit({ maxSize: 2048, onError: (c) => c.json({ fehler: "Anfrage zu groß." }, 413) });
  api.post("/api/messwerte", nurMit(konfig.stationSchluessel), groesse, async (c) => {
    const { temperatur, luftdruck } = await alsObjekt(c.req);
    if (!imBereich(temperatur, TEMPERATUR) || !imBereich(luftdruck, LUFTDRUCK)) {
      return c.json(
        { fehler: "temperatur (-40 bis 85 °C) und luftdruck (300 bis 1100 hPa) müssen Zahlen im Messbereich sein." },
        400,
      );
    }
    db.speichere({ temperatur, luftdruck, gemessenAm: jetzt() });
    return c.json({ gespeichert: true }, 201);
  });

  // App und Home Assistant -> Server
  api.get("/api/empfehlung", nurMit(konfig.leseSchluessel), (c) =>
    c.json(aktuelleEmpfehlung(db, konfig.maxAlter, jetzt())),
  );

  api.get("/api/messwerte", nurMit(konfig.leseSchluessel), (c) => {
    const stunden = Number(c.req.query("stunden") ?? 24);
    if (!Number.isFinite(stunden) || stunden <= 0 || stunden > 168) {
      return c.json({ fehler: "stunden muss zwischen 0 und 168 liegen." }, 400);
    }
    const werte = db.seit(jetzt() - stunden * STUNDE);
    return c.json(werte.map((wert) => ({ ...wert, gemessenAm: new Date(wert.gemessenAm).toISOString() })));
  });

  // Die App meldet sich für die tägliche Nachricht an oder ändert die Uhrzeit.
  api.put("/api/push", nurMit(konfig.leseSchluessel), groesse, async (c) => {
    if (!sende) return c.json({ fehler: PUSH_FEHLT }, 503);
    const { token, uhrzeit } = await alsObjekt(c.req);
    if (!istToken(token) || typeof uhrzeit !== "string" || !UHRZEIT.test(uhrzeit)) {
      return c.json({ fehler: "token und uhrzeit (HH:MM) sind nötig." }, 400);
    }
    // Ist die Uhrzeit heute schon vorbei, beginnt es morgen.
    const { datum, minuten } = ortszeit(jetzt(), konfig.zeitzone);
    db.speicherePushGeraet({ token, uhrzeit, zuletztAm: minuten >= alsMinuten(uhrzeit) ? datum : null });
    return c.json({ gespeichert: true });
  });

  api.delete("/api/push", nurMit(konfig.leseSchluessel), groesse, async (c) => {
    const { token } = await alsObjekt(c.req);
    if (!istToken(token)) return c.json({ fehler: "token ist nötig." }, 400);
    db.entfernePushGeraet(token);
    return c.json({ entfernt: true });
  });

  // Schickt die aktuelle Empfehlung sofort, um die Einrichtung zu prüfen.
  api.post("/api/push/test", nurMit(konfig.leseSchluessel), groesse, async (c) => {
    if (!sende) return c.json({ fehler: PUSH_FEHLT }, 503);
    const { token } = await alsObjekt(c.req);
    if (!istToken(token)) return c.json({ fehler: "token ist nötig." }, 400);
    try {
      const ergebnis = await sende(token, alsNachricht(aktuelleEmpfehlung(db, konfig.maxAlter, jetzt())));
      if (ergebnis === "gesendet") return c.json({ gesendet: true });
    } catch (fehler) {
      console.error("Testnachricht fehlgeschlagen:", fehler);
    }
    return c.json({ fehler: "Firebase hat die Nachricht nicht angenommen. Details stehen im Server-Log." }, 502);
  });

  api.notFound((c) => c.json({ fehler: "Nicht gefunden." }, 404));
  api.onError((fehler, c) => {
    console.error(fehler);
    return c.json({ fehler: "Interner Fehler." }, 500);
  });

  return api;
}

async function alsObjekt(anfrage: HonoRequest): Promise<Record<string, unknown>> {
  const daten: unknown = await anfrage.json().catch(() => null);
  return typeof daten === "object" && daten !== null ? (daten as Record<string, unknown>) : {};
}

function istToken(wert: unknown): wert is string {
  return typeof wert === "string" && wert.length >= 20 && wert.length <= 1000;
}

function imBereich(wert: unknown, bereich: { min: number; max: number }): wert is number {
  return typeof wert === "number" && wert >= bereich.min && wert <= bereich.max;
}

/** Lässt nur Anfragen mit "Authorization: Bearer <schluessel>" durch. */
function nurMit(schluessel: string): MiddlewareHandler {
  // Gehashte Werte sind gleich lang, so geht der Vergleich in konstanter Zeit.
  const hash = (text: string) => createHash("sha256").update(text).digest();
  const erwartet = hash(`Bearer ${schluessel}`);
  return async (c, next) => {
    if (!timingSafeEqual(hash(c.req.header("Authorization") ?? ""), erwartet)) {
      return c.json({ fehler: "Zugangsschlüssel fehlt oder ist falsch." }, 401);
    }
    await next();
  };
}
