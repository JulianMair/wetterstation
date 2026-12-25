// Einrichtung über das Handy, damit WLAN-Passwort und Schlüssel nie im Quellcode stehen.
//
// Der ESP32 öffnet ein eigenes, mit WPA2 verschlüsseltes WLAN und zeigt darin ein Formular.
// Die Angaben landen im internen Speicher (NVS) des ESP32 und werden nirgends ausgegeben.
#pragma once

#include <DNSServer.h>
#include <Preferences.h>
#include <WebServer.h>
#include <WiFi.h>
#include <vector>

const char EINRICHTUNG_WLAN[] = "Wetterstation-Einrichtung";

struct Zugang {
  String wlan;
  String passwort;
  String server;
  String schluessel;

  bool vollstaendig() const {
    return wlan.length() > 0 && server.length() > 0 && schluessel.length() > 0;
  }
};

Zugang ladeZugang() {
  Preferences speicher;
  Zugang z;
  if (speicher.begin("wetter", true)) {
    z.wlan = speicher.getString("wlan", "");
    z.passwort = speicher.getString("passwort", "");
    z.server = speicher.getString("server", "");
    z.schluessel = speicher.getString("schluessel", "");
    speicher.end();
  }
  return z;
}

bool speichereZugang(const Zugang &z) {
  Preferences speicher;
  if (!speicher.begin("wetter", false)) return false;
  speicher.putString("wlan", z.wlan);
  speicher.putString("passwort", z.passwort);
  speicher.putString("server", z.server);
  speicher.putString("schluessel", z.schluessel);
  speicher.end();
  return true;
}

/** Macht fremden Text (z. B. Namen von Nachbar-WLANs) in HTML ungefährlich. */
String htmlSicher(const String &text) {
  String sicher;
  for (size_t i = 0; i < text.length(); i++) {
    char c = text[i];
    if (c == '&') sicher += "&amp;";
    else if (c == '<') sicher += "&lt;";
    else if (c == '>') sicher += "&gt;";
    else if (c == '"') sicher += "&quot;";
    else if (c == '\'') sicher += "&#39;";
    else sicher += c;
  }
  return sicher;
}

/**
 * Übernimmt die Formulareingaben. Leere Geheimnisse behalten den gespeicherten Wert,
 * das Passwort aber nur, solange das WLAN dasselbe bleibt.
 * Liefert einen Fehlertext oder "" bei Erfolg.
 */
String pruefeEingabe(const Zugang &alt, Zugang &neu) {
  neu.server.trim();
  neu.schluessel.trim();
  while (neu.server.endsWith("/")) neu.server.remove(neu.server.length() - 1);
  if (neu.passwort.length() == 0 && neu.wlan == alt.wlan) neu.passwort = alt.passwort;
  if (neu.schluessel.length() == 0) neu.schluessel = alt.schluessel;

  if (neu.wlan.length() == 0 || neu.wlan.length() > 32) return "Bitte ein WLAN auswählen.";
  if (neu.passwort.length() < 8 || neu.passwort.length() > 63) {
    return "Bitte das Passwort dieses WLANs eingeben (8 bis 63 Zeichen).";
  }
  if (!neu.server.startsWith("http://") && !neu.server.startsWith("https://")) {
    return "Die Server-Adresse muss mit http:// beginnen.";
  }
  if (neu.schluessel.length() < 32) return "Der Stations-Schlüssel muss mindestens 32 Zeichen lang sein.";
  return "";
}

/** Namen der WLANs in Reichweite, stärkstes zuerst, ohne doppelte und versteckte. */
std::vector<String> sucheWlans() {
  std::vector<String> netze;
  int anzahl = WiFi.scanNetworks();
  for (int i = 0; i < anzahl; i++) {
    String name = WiFi.SSID(i);
    bool bekannt = name.length() == 0;
    for (const String &n : netze) bekannt = bekannt || n == name;
    if (!bekannt) netze.push_back(name);
  }
  WiFi.scanDelete();
  return netze;
}

/** Auswahlmenü der gefundenen WLANs, dazu ein Textfeld für alle anderen. */
String wlanAuswahl(const String &gewaehlt, const std::vector<String> &netze) {
  String s = "<label for=w>WLAN (2,4 GHz)</label>";
  if (netze.empty()) {
    return s + "<p>Kein WLAN gefunden, bitte den Namen eintippen.</p>"
               "<input id=w name=anderes maxlength=32 required value='" + htmlSicher(gewaehlt) + "'>";
  }
  bool inListe = false;
  s += "<select id=w name=wlan>";
  if (gewaehlt.length() == 0) s += "<option value='' disabled selected>Bitte auswählen</option>";
  for (const String &n : netze) {
    bool treffer = n == gewaehlt;
    inListe = inListe || treffer;
    s += "<option value='" + htmlSicher(n) + (treffer ? "' selected>" : "'>") + htmlSicher(n) + "</option>";
  }
  bool eigenes = gewaehlt.length() > 0 && !inListe;
  s += String("<option value=''") + (eigenes ? " selected" : "") + ">Anderes WLAN …</option></select>";
  // Das Textfeld bleibt immer sichtbar, damit das Formular ohne JavaScript auskommt.
  s += "<label for=a>Nur bei „Anderes WLAN“: Name</label><input id=a name=anderes maxlength=32 value='" +
       (eigenes ? htmlSicher(gewaehlt) : String("")) + "'>";
  return s;
}

String formularSeite(const Zugang &z, const std::vector<String> &netze, const String &fehler) {
  String s =
      "<!doctype html><html lang=de><meta charset=utf-8>"
      "<meta name=viewport content='width=device-width,initial-scale=1'><title>Wetterstation</title>"
      "<style>body{font:17px sans-serif;max-width:26rem;margin:auto;padding:20px;color:#1c2528;background:#f4f6f6}"
      "label{display:block;margin:18px 0 6px;font-weight:600}"
      "input,select{width:100%;box-sizing:border-box;padding:12px;font-size:17px;border:1px solid #a9b4b8;border-radius:8px;background:#fff;color:inherit}"
      "button{width:100%;margin-top:26px;padding:15px;font-size:17px;font-weight:600;border:0;border-radius:12px;"
      "background:#2c5461;color:#fff}.f{color:#a32020}</style><h1>Wetterstation einrichten</h1>";
  if (fehler.length() > 0) s += "<p class=f role=alert>" + htmlSicher(fehler) + "</p>";
  s += "<form method=post action=/speichern autocomplete=off>" +
       wlanAuswahl(z.wlan, netze) +
       "<label for=p>WLAN-Passwort</label><input id=p name=passwort type=password maxlength=63";
  s += z.passwort.length() > 0 ? " placeholder='gespeichert, leer lassen zum Behalten'" : " required";
  s += "><label for=s>Adresse des Servers</label>"
       "<input id=s name=server inputmode=url placeholder='http://192.168.1.50:3000' required value='" +
       htmlSicher(z.server) +
       "'><label for=k>Stations-Schlüssel</label><input id=k name=schluessel type=password";
  s += z.schluessel.length() > 0 ? " placeholder='gespeichert, leer lassen zum Behalten'" : " required";
  s += "><button>Speichern</button></form></html>";
  return s;
}

/** Zufälliges Passwort für das Einrichtungs-WLAN, ohne leicht verwechselbare Zeichen. */
String zufallsPasswort() {
  const char zeichen[] = "abcdefghjkmnpqrstuvwxyz23456789";
  String passwort;
  for (int i = 0; i < 10; i++) passwort += zeichen[esp_random() % (sizeof(zeichen) - 1)];
  return passwort;
}

/** Öffnet das Einrichtungs-WLAN und startet nach dem Speichern neu. Kehrt nicht zurück. */
void einrichten() {
  Zugang alt = ladeZugang();

  WiFi.disconnect();
  WiFi.mode(WIFI_AP_STA);
  std::vector<String> netze = sucheWlans();

  String passwort = zufallsPasswort();
  WiFi.mode(WIFI_AP);
  WiFi.softAP(EINRICHTUNG_WLAN, passwort.c_str());
  delay(200);
  String adresse = "http://" + WiFi.softAPIP().toString() + "/";

  // Jede Adresse führt zum Formular, dadurch öffnet das Handy es meist von selbst.
  DNSServer dns;
  dns.start(53, "*", WiFi.softAPIP());

  WebServer web(80);
  bool gespeichert = false;
  web.on("/", HTTP_GET, [&]() { web.send(200, "text/html; charset=utf-8", formularSeite(alt, netze, "")); });
  web.on("/speichern", HTTP_POST, [&]() {
    String wlan = web.arg("wlan");
    if (wlan.length() == 0) {
      wlan = web.arg("anderes");
      wlan.trim();
    }
    Zugang neu = {wlan, web.arg("passwort"), web.arg("server"), web.arg("schluessel")};
    String fehler = pruefeEingabe(alt, neu);
    if (fehler.length() == 0 && !speichereZugang(neu)) fehler = "Speichern fehlgeschlagen, bitte noch einmal versuchen.";
    if (fehler.length() > 0) {
      // Eingetippte Geheimnisse werden nicht in die Seite zurückgeschrieben.
      Zugang anzeige = {neu.wlan, alt.passwort, neu.server, alt.schluessel};
      web.send(400, "text/html; charset=utf-8", formularSeite(anzeige, netze, fehler));
      return;
    }
    web.send(200, "text/html; charset=utf-8",
             "<!doctype html><meta charset=utf-8><meta name=viewport content='width=device-width'>"
             "<p style='font:20px sans-serif;padding:20px'>Gespeichert. Die Wetterstation startet neu.</p>");
    gespeichert = true;
  });
  web.onNotFound([&]() {
    web.sendHeader("Location", adresse);
    web.send(302, "text/plain", "");
  });
  web.begin();

  Serial.printf("\n--- Einrichtung --- (%u WLANs gefunden)\n", (unsigned)netze.size());
  Serial.printf("1. Handy mit dem WLAN \"%s\" verbinden\n", EINRICHTUNG_WLAN);
  Serial.printf("   Passwort (gilt nur dieses Mal): %s\n", passwort.c_str());
  Serial.printf("2. Im Browser %s öffnen, falls die Seite nicht von selbst erscheint\n", adresse.c_str());

  while (!gespeichert) {
    dns.processNextRequest();
    web.handleClient();
    delay(2);
  }
  Serial.println("Gespeichert, Neustart");
  delay(1500);  // damit das Handy die Bestätigung noch bekommt
  ESP.restart();
}
