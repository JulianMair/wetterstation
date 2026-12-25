import assert from "node:assert/strict";
import { test } from "node:test";
import { bewerte, kleidungFuer, type Messwert } from "../src/regeln.ts";

const MINUTE = 60_000;
const JETZT = Date.UTC(2026, 11, 22, 7, 0);
const MAX_ALTER = 30 * MINUTE;

const wert = (vorMinuten: number, temperatur: number, luftdruck: number): Messwert => ({
  temperatur,
  luftdruck,
  gemessenAm: JETZT - vorMinuten * MINUTE,
});

test("Temperaturgrenzen gehören zur wärmeren Stufe", () => {
  assert.equal(kleidungFuer(-10), "Winterjacke");
  assert.equal(kleidungFuer(4.9), "Winterjacke");
  assert.equal(kleidungFuer(5), "Übergangsjacke");
  assert.equal(kleidungFuer(12), "Pullover");
  assert.equal(kleidungFuer(18), "T-Shirt");
});

test("Fallender Druck ergänzt Regenschutz", () => {
  const e = bewerte([wert(180, 4, 1005), wert(0, 4, 1003)], JETZT, MAX_ALTER);
  assert.equal(e.empfehlung, "Winterjacke und Regenschutz");
  assert.equal(e.drucktrend, "fallend");
  assert.equal(e.druckaenderung3h, -2);
});

test("Kleine Druckänderung gilt als gleichbleibend", () => {
  const e = bewerte([wert(180, 20, 1005), wert(0, 20, 1003.1)], JETZT, MAX_ALTER);
  assert.equal(e.empfehlung, "T-Shirt");
  assert.equal(e.drucktrend, "gleichbleibend");
});

test("Steigender Druck braucht keinen Regenschutz", () => {
  const e = bewerte([wert(180, 20, 1000), wert(0, 20, 1003)], JETZT, MAX_ALTER);
  assert.equal(e.drucktrend, "steigend");
  assert.equal(e.regenschutz, false);
});

test("Ohne Vergleichswert von vor 3 Stunden ist der Trend unbekannt", () => {
  const e = bewerte([wert(60, 10, 1010), wert(0, 10, 1000)], JETZT, MAX_ALTER);
  assert.equal(e.drucktrend, "unbekannt");
  assert.equal(e.empfehlung, "Übergangsjacke");
});

test("Veraltete Werte liefern Messwerte, aber keine Empfehlung", () => {
  const e = bewerte([wert(31, 10, 1010)], JETZT, MAX_ALTER);
  assert.equal(e.status, "veraltet");
  assert.equal(e.empfehlung, null);
  assert.equal(e.temperatur, 10);
});

test("Leere Datenbank", () => {
  assert.equal(bewerte([], JETZT, MAX_ALTER).status, "keine_daten");
});
