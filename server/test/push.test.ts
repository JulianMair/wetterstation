import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { test } from "node:test";
import { Datenbank } from "../src/datenbank.ts";
import { erstelleSender, type Sender } from "../src/firebase.ts";
import { alsNachricht, ortszeit, sendeFaellige } from "../src/push.ts";
import { bewerte } from "../src/regeln.ts";

const TOKEN = "t".repeat(150);
const empfehlung = () => bewerte([{ temperatur: 4.2, luftdruck: 1000, gemessenAm: 0 }], 0, 1);

function aufbau(ergebnis: () => ReturnType<Sender>) {
  const db = new Datenbank(":memory:");
  db.speicherePushGeraet({ token: TOKEN, uhrzeit: "07:00", zuletztAm: null });
  let anzahl = 0;
  const um = (uhrzeit: string, datum = "2026-12-22") => {
    const [h, m] = uhrzeit.split(":").map(Number) as [number, number];
    const sende: Sender = () => (anzahl++, ergebnis());
    return sendeFaellige(db, sende, empfehlung, { datum, minuten: h * 60 + m });
  };
  return { db, um, anzahl: () => anzahl };
}

test("Ortszeit berücksichtigt Sommer- und Winterzeit", () => {
  assert.deepEqual(ortszeit(Date.UTC(2026, 11, 22, 6, 5), "Europe/Berlin"), { datum: "2026-12-22", minuten: 425 });
  assert.deepEqual(ortszeit(Date.UTC(2026, 6, 1, 22, 30), "Europe/Berlin"), { datum: "2026-07-02", minuten: 30 });
});

test("Genau eine Nachricht pro Tag, auch verspätet, aber nicht nach über einer Stunde", async () => {
  const { um, anzahl } = aufbau(async () => "gesendet");
  await um("06:59");
  assert.equal(anzahl(), 0);
  await um("07:00");
  await um("07:01");
  assert.equal(anzahl(), 1);
  await um("08:01", "2026-12-23");
  assert.equal(anzahl(), 1);
  await um("07:40", "2026-12-24");
  assert.equal(anzahl(), 2);
});

test("Nach einem Fehler wird es erneut versucht, ungültige Geräte werden entfernt", async (t) => {
  t.mock.method(console, "error", () => {});
  let klappt = false;
  const a = aufbau(async () => {
    if (!klappt) throw new Error("Netzwerk");
    return "gesendet";
  });
  await a.um("07:00");
  klappt = true;
  await a.um("07:01");
  await a.um("07:02");
  assert.equal(a.anzahl(), 2);

  const b = aufbau(async () => "ungueltig");
  await b.um("07:00");
  assert.equal(b.db.pushGeraete().length, 0);
});

test("Text der Nachricht", () => {
  const verlauf = [
    { temperatur: 4, luftdruck: 1005, gemessenAm: 0 },
    { temperatur: 4.2, luftdruck: 1001, gemessenAm: 180 * 60_000 },
  ];
  assert.deepEqual(alsNachricht(bewerte(verlauf, 180 * 60_000, 1)), {
    titel: "Winterjacke und Regenschutz",
    text: "4,2 °C, Luftdruck fällt",
  });
  assert.equal(alsNachricht(bewerte([], 0, 1)).titel, "Keine Empfehlung möglich");
});

test("Firebase-Anfragen sind korrekt signiert und aufgebaut", async () => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const konto = {
    project_id: "projekt",
    client_email: "dienst@projekt.example",
    private_key: privateKey.export({ type: "pkcs8", format: "pem" }) as string,
  };
  const anfragen: { url: string; init: RequestInit }[] = [];
  let antwort = new Response("{}");
  const hole = (async (url: string, init: RequestInit) => {
    anfragen.push({ url, init });
    return url.includes("oauth2") ? Response.json({ access_token: "zugang", expires_in: 3600 }) : antwort;
  }) as typeof fetch;
  const sende = erstelleSender(konto, hole);

  assert.equal(await sende(TOKEN, { titel: "Pullover", text: "14 °C" }), "gesendet");
  const jwt = (anfragen[0]!.init.body as URLSearchParams).get("assertion")!;
  const [kopf, inhalt, signatur] = jwt.split(".") as [string, string, string];
  assert.ok(verify("RSA-SHA256", Buffer.from(`${kopf}.${inhalt}`), publicKey, Buffer.from(signatur, "base64url")));
  assert.equal(JSON.parse(Buffer.from(inhalt, "base64url").toString()).iss, konto.client_email);
  assert.equal(anfragen[1]!.url, "https://fcm.googleapis.com/v1/projects/projekt/messages:send");
  assert.equal(new Headers(anfragen[1]!.init.headers).get("Authorization"), "Bearer zugang");
  assert.equal(JSON.parse(anfragen[1]!.init.body as string).message.token, TOKEN);

  antwort = Response.json({ error: { details: [{ errorCode: "UNREGISTERED" }] } }, { status: 404 });
  assert.equal(await sende(TOKEN, { titel: "", text: "" }), "ungueltig");
  assert.equal(anfragen.length, 3, "Zugangstoken wird wiederverwendet");
  antwort = new Response("kaputt", { status: 500 });
  await assert.rejects(sende(TOKEN, { titel: "", text: "" }), /500/);
});
