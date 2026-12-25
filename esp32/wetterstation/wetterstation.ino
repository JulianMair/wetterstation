// Smarte Wetterstation: misst Temperatur und Luftdruck und sendet beides an den eigenen Server.
// Board: ESP32-S3, Sensor: BMP280 über I²C

#include <WiFi.h>
#include <HTTPClient.h>
#include <NetworkClientSecure.h>
#include "einrichtung.h"

// 1 = erfundene Werte senden, solange kein Sensor angeschlossen ist
// 0 = echte Werte vom BMP280
#define SENSOR_SIMULIEREN 0

#if !SENSOR_SIMULIEREN
#include <Wire.h>
#include <Adafruit_BMP280.h>
#endif

const int PIN_SDA = 15;
const int PIN_SCL = 16;
const int PIN_BOOT = 0;  // BOOT-Taste auf dem Board: 3 Sekunden halten öffnet die Einrichtung

const unsigned long MESSINTERVALL = 10UL * 60UL * 1000UL;  // 10 Minuten
const unsigned long WIEDERHOLUNG = 60UL * 1000UL;          // nach einem Fehler: 1 Minute
const unsigned long WLAN_TIMEOUT = 20UL * 1000UL;

struct Messwert {
  float temperatur;  // °C
  float luftdruck;   // hPa
};

Zugang zugang;

// ---------- Messen ----------

#if SENSOR_SIMULIEREN

// Langsame Wellen: Temperatur zwischen 2 und 18 °C, Luftdruck zwischen 1001 und 1009 hPa.
// Der Druck fällt und steigt im Wechsel, so lässt sich auch die Regenschutz-Regel beobachten.
bool messen(Messwert &wert) {
  float stunden = millis() / 3600000.0f;
  wert.temperatur = 10.0f + 8.0f * sinf(2.0f * PI * stunden / 2.0f);
  wert.luftdruck = 1005.0f - 4.0f * sinf(2.0f * PI * stunden / 6.0f);
  return true;
}

#else

Adafruit_BMP280 bmp;
bool sensorBereit = false;

bool sensorStarten() {
  // Je nach Modul ist die Adresse 0x76 oder 0x77.
  if (!bmp.begin(0x76) && !bmp.begin(0x77)) {
    Serial.println("BMP280 nicht gefunden, Verkabelung prüfen");
    return false;
  }
  // Einzelmessung auf Abruf: Dazwischen schläft der Sensor und erwärmt sich nicht selbst.
  bmp.setSampling(Adafruit_BMP280::MODE_FORCED, Adafruit_BMP280::SAMPLING_X2,
                  Adafruit_BMP280::SAMPLING_X16, Adafruit_BMP280::FILTER_OFF);
  return true;
}

bool messen(Messwert &wert) {
  if (!sensorBereit) sensorBereit = sensorStarten();
  if (!sensorBereit) return false;

  bool gemessen = bmp.takeForcedMeasurement();
  wert.temperatur = bmp.readTemperature();
  wert.luftdruck = bmp.readPressure() / 100.0f;  // Pa -> hPa

  // Messbereich des BMP280. Auch NaN (ungültige Messung) fällt hier durch.
  bool plausibel = wert.temperatur >= -40 && wert.temperatur <= 85 &&
                   wert.luftdruck >= 300 && wert.luftdruck <= 1100;
  if (!gemessen || !plausibel) {
    Serial.println("Messung fehlgeschlagen, Sensor wird neu gestartet");
    sensorBereit = false;
    return false;
  }
  return true;
}

#endif

// ---------- Senden ----------

bool wlanVerbinden() {
  if (WiFi.status() == WL_CONNECTED) return true;

  Serial.printf("Verbinde mit WLAN \"%s\" ", zugang.wlan.c_str());
  WiFi.disconnect();
  WiFi.begin(zugang.wlan.c_str(), zugang.passwort.c_str());
  unsigned long start = millis();
  while (WiFi.status() != WL_CONNECTED) {
    if (millis() - start > WLAN_TIMEOUT) {
      Serial.println("fehlgeschlagen (Name, Passwort und 2,4 GHz prüfen)");
      return false;
    }
    delay(500);
    Serial.print(".");
  }
  Serial.printf(" verbunden, IP %s\n", WiFi.localIP().toString().c_str());
  return true;
}

bool senden(const Messwert &wert) {
  char json[64];
  snprintf(json, sizeof(json), "{\"temperatur\":%.2f,\"luftdruck\":%.2f}", wert.temperatur, wert.luftdruck);

  // Bei https:// muss das Zertifikat zur Adresse passen und von einer bekannten Stelle stammen.
  // Sonst bricht die Verbindung ab, bevor der Schlüssel gesendet wird.
  bool verschluesselt = zugang.server.startsWith("https://");
  NetworkClient offen;
  NetworkClientSecure sicher;
  sicher.useBuiltinCACertBundle();

  HTTPClient http;  // nach den Verbindungen angelegt, damit es vor ihnen aufgeräumt wird
  http.setConnectTimeout(5000);
  http.setTimeout(5000);
  if (!http.begin(verschluesselt ? sicher : offen, zugang.server + "/api/messwerte")) {
    Serial.println("Die Server-Adresse ist ungültig");
    return false;
  }
  http.addHeader("Content-Type", "application/json");
  http.addHeader("Authorization", "Bearer " + zugang.schluessel);
  int code = http.POST(json);
  http.end();

  if (code == 201) {
    Serial.println("Gesendet");
    return true;
  }
  if (code == 401) {
    Serial.println("Abgelehnt: Der Stations-Schlüssel stimmt nicht mit dem Server überein");
  } else if (code < 0) {
    Serial.printf("Server nicht erreichbar: %s\n", HTTPClient::errorToString(code).c_str());
    char grund[100] = "";
    if (verschluesselt && sicher.lastError(grund, sizeof(grund)) < 0) {
      Serial.printf("HTTPS-Fehler: %s (Zertifikat und Domain prüfen)\n", grund);
    }
  } else {
    Serial.printf("Server antwortet mit Fehler %d\n", code);
  }
  return false;
}

// ---------- Ablauf ----------

/** Wartet und öffnet die Einrichtung, sobald die BOOT-Taste 3 Sekunden gehalten wird. */
void warte(unsigned long dauer) {
  unsigned long start = millis();
  unsigned long gedruecktSeit = 0;
  while (millis() - start < dauer) {
    if (digitalRead(PIN_BOOT) == HIGH) gedruecktSeit = 0;
    else if (gedruecktSeit == 0) gedruecktSeit = millis();
    else if (millis() - gedruecktSeit >= 3000) einrichten();
    delay(50);
  }
}

void setup() {
  Serial.begin(115200);
  delay(1000);  // Zeit, damit sich der serielle Monitor verbindet
  Serial.println("\nWetterstation startet");
#if SENSOR_SIMULIEREN
  Serial.println("ACHTUNG: Es werden erfundene Messwerte gesendet (SENSOR_SIMULIEREN 1)");
#else
  Wire.begin(PIN_SDA, PIN_SCL);
#endif
  pinMode(PIN_BOOT, INPUT_PULLUP);
  WiFi.persistent(false);  // keine zweite Kopie des Passworts durch den WLAN-Treiber

  zugang = ladeZugang();
  if (!zugang.vollstaendig()) einrichten();

  Serial.println("Einrichtung ändern: BOOT-Taste 3 Sekunden halten");
  WiFi.mode(WIFI_STA);
}

void loop() {
  Messwert wert;
  bool erfolgreich = false;
  if (messen(wert)) {
    Serial.printf("%.1f °C, %.1f hPa\n", wert.temperatur, wert.luftdruck);
    erfolgreich = wlanVerbinden() && senden(wert);
  }
  warte(erfolgreich ? MESSINTERVALL : WIEDERHOLUNG);
}
