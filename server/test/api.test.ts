import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { erstelleApi } from "../src/api.ts";
import { Datenbank } from "../src/datenbank.ts";
import type { Nachricht, Sender } from "../src/firebase.ts";
import { ladeKonfiguration } from "../src/konfiguration.ts";
import { erzeugeVerlauf } from "../src/simulation.ts";

const STATION = "s".repeat(64);
const LESEN = "l".repeat(64);
const MINUTE = 60_000;

let zeit: number;
let db: Datenbank;
let api: ReturnType<typeof erstelleApi>;
let gesendet: Nachricht[];
const sende: Sender = async (_token, nachricht) => {
  gesendet.push(nachricht);
  return "gesendet";
};

beforeEach(() => {
  zeit = Date.UTC(2026, 11, 22, 7, 0);
  gesendet = [];
  db = new Datenbank(":memory:");
  api = erstelleApi(db, { stationSchluessel: STATION, leseSchluessel: LESEN, maxAlter: 30 * MINUTE, zeitzone: "Europe/Berlin" }, sende, () => zeit);
});

const sendeWert = (body: string, schluessel = STATION) =>
  api.request("/api/messwerte", {
    method: "POST",
    headers: { Authorization: `Bearer ${schluessel}`, "Content-Type": "application/json" },
    body,
  });
const lese = (pfad: string, schluessel = LESEN) =>
  api.request(pfad, { headers: { Authorization: `Bearer ${schluessel}` } });

test("Gesendete Messwerte ergeben eine Empfehlung mit Trend", async () => {
  assert.equal((await sendeWert('{"temperatur":10,"luftdruck":1010}')).status, 201);
  zeit += 180 * MINUTE;
  assert.equal((await sendeWert('{"temperatur":3.96,"luftdruck":1006}')).status, 201);

  const antwort = await lese("/api/empfehlung");
  assert.equal(antwort.status, 200);
  assert.deepEqual(await antwort.json(), {
    status: "ok",
    empfehlung: "Winterjacke und Regenschutz",
    temperatur: 4,
    luftdruck: 1006,
    druckaenderung3h: -4,
    drucktrend: "fallend",
    regenschutz: true,
    gemessenAm: "2026-12-22T10:00:00.000Z",
  });
});

test("Jeder Schlüssel gilt nur für seinen Zweck", async () => {
  const gueltig = '{"temperatur":10,"luftdruck":1010}';
  assert.equal((await sendeWert(gueltig, LESEN)).status, 401);
  assert.equal((await lese("/api/empfehlung", STATION)).status, 401);
  assert.equal((await lese("/api/messwerte", "falsch")).status, 401);
  assert.equal((await api.request("/api/empfehlung")).status, 401);
  assert.equal(db.neuesterZeitpunkt(), null);
});

test("Ungültige Messwerte werden abgelehnt", async () => {
  for (const body of [
    "",
    "null",
    "kein json",
    '{"temperatur":nan,"luftdruck":1010}',
    '{"temperatur":"10","luftdruck":1010}',
    '{"temperatur":10}',
    '{"temperatur":10,"luftdruck":101000}',
    '{"temperatur":-140,"luftdruck":1010}',
  ]) {
    assert.equal((await sendeWert(body)).status, 400, body);
  }
  assert.equal((await sendeWert(`{"x":"${"a".repeat(3000)}"}`)).status, 413);
  assert.equal(db.neuesterZeitpunkt(), null);
});

test("Der Verlauf ist auf den Zeitraum begrenzt", async () => {
  await sendeWert('{"temperatur":10,"luftdruck":1010}');
  zeit += 120 * MINUTE;
  await sendeWert('{"temperatur":11,"luftdruck":1011}');

  const alle = (await (await lese("/api/messwerte")).json()) as unknown[];
  assert.equal(alle.length, 2);
  assert.deepEqual(await (await lese("/api/messwerte?stunden=1")).json(), [
    { temperatur: 11, luftdruck: 1011, gemessenAm: "2026-12-22T09:00:00.000Z" },
  ]);
  assert.equal((await lese("/api/messwerte?stunden=abc")).status, 400);
  assert.equal((await lese("/api/messwerte?stunden=1000")).status, 400);
});

test("Simulationsszenarien liefern die erwartete Empfehlung", async () => {
  const erwartet = {
    frost: "Winterjacke",
    herbst: "Übergangsjacke",
    regen: "Pullover und Regenschutz",
    sommer: "T-Shirt",
  };
  for (const [name, empfehlung] of Object.entries(erwartet)) {
    db.ersetzeSimulation(erzeugeVerlauf(name, zeit));
    const antwort = (await (await lese("/api/empfehlung")).json()) as { empfehlung: string };
    assert.equal(antwort.empfehlung, empfehlung, name);
  }
});

test("Ein echter Messwert verdrängt die Simulation", async () => {
  db.ersetzeSimulation(erzeugeVerlauf("frost", zeit));
  assert.equal(db.hatEchteWerteSeit(0), false);
  await sendeWert('{"temperatur":20,"luftdruck":1010}');
  assert.equal(db.hatEchteWerteSeit(0), true);
  assert.equal(db.seit(0).length, 1);
});

test("Fehlende, zu kurze oder gleiche Schlüssel verhindern den Start", () => {
  assert.throws(() => ladeKonfiguration({}), /STATION_SCHLUESSEL/);
  assert.throws(() => ladeKonfiguration({ STATION_SCHLUESSEL: STATION, LESE_SCHLUESSEL: "kurz" }), /LESE_SCHLUESSEL/);
  assert.throws(() => ladeKonfiguration({ STATION_SCHLUESSEL: STATION, LESE_SCHLUESSEL: STATION }), /verschieden/);
  assert.equal(ladeKonfiguration({ STATION_SCHLUESSEL: STATION, LESE_SCHLUESSEL: LESEN }).port, 3000);
});

const pushAnfrage = (method: string, pfad: string, body: object, schluessel = LESEN, ziel = api) =>
  ziel.request(pfad, { method, headers: { Authorization: `Bearer ${schluessel}` }, body: JSON.stringify(body) });

test("Anmelden, Uhrzeit ändern und abmelden für die tägliche Nachricht", async () => {
  const token = "t".repeat(150);
  // 08:00 Uhr in Berlin: 07:00 ist heute vorbei, 09:15 kommt noch.
  assert.equal((await pushAnfrage("PUT", "/api/push", { token, uhrzeit: "07:00" })).status, 200);
  assert.deepEqual({ ...db.pushGeraete()[0] }, { token, uhrzeit: "07:00", zuletztAm: "2026-12-22" });
  assert.equal((await pushAnfrage("PUT", "/api/push", { token, uhrzeit: "09:15" })).status, 200);
  assert.deepEqual({ ...db.pushGeraete()[0] }, { token, uhrzeit: "09:15", zuletztAm: null });
  assert.equal((await pushAnfrage("DELETE", "/api/push", { token })).status, 200);
  assert.equal(db.pushGeraete().length, 0);

  assert.equal((await pushAnfrage("PUT", "/api/push", { token, uhrzeit: "25:00" })).status, 400);
  assert.equal((await pushAnfrage("PUT", "/api/push", { token: "kurz", uhrzeit: "07:00" })).status, 400);
  assert.equal((await pushAnfrage("PUT", "/api/push", { token, uhrzeit: "07:00" }, STATION)).status, 401);
});

test("Testnachricht enthält die aktuelle Empfehlung", async () => {
  await sendeWert('{"temperatur":4.2,"luftdruck":1010}');
  assert.equal((await pushAnfrage("POST", "/api/push/test", { token: "t".repeat(150) })).status, 200);
  assert.deepEqual(gesendet, [{ titel: "Winterjacke", text: "4,2 °C" }]);
});

test("Ohne Firebase meldet die API, dass Push nicht eingerichtet ist", async () => {
  const ohne = erstelleApi(db, { stationSchluessel: STATION, leseSchluessel: LESEN, maxAlter: 1, zeitzone: "Europe/Berlin" });
  const antwort = await pushAnfrage("PUT", "/api/push", { token: "t".repeat(150), uhrzeit: "07:00" }, LESEN, ohne);
  assert.equal(antwort.status, 503);
});
