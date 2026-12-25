# Wetterstation: ESP32-S3

Misst alle 10 Minuten Temperatur und Luftdruck und sendet beides per WLAN an den Server.
Nach einem Fehler versucht die Station es nach einer Minute erneut.

## Arduino IDE einrichten

1. **Boards Manager:** „esp32“ von Espressif Systems installieren
   (kompiliert mit Version 3.3.12, rund 1,8 GB Download).
2. **Library Manager:** „Adafruit BMP280 Library“ mit allen Abhängigkeiten installieren
   (kompiliert mit Version 3.0.0).
3. **Tools > Board:** „ESP32S3 Dev Module“.
4. **Tools > USB CDC On Boot:** „Enabled“, falls der serielle Monitor leer bleibt.

## Aufspielen und einrichten

WLAN-Passwort und Stations-Schlüssel stehen nicht im Code. Man gibt sie einmal am Handy ein:

1. `wetterstation/wetterstation.ino` öffnen, unter **Tools > Port** das Board wählen und hochladen.
2. Seriellen Monitor mit 115200 Baud öffnen. Dort stehen Name und Passwort des Einrichtungs-WLANs.
   Erscheint nichts, kurz RESET drücken.
3. Handy mit „Wetterstation-Einrichtung“ verbinden. Das Formular öffnet sich meist von selbst,
   sonst http://192.168.4.1 aufrufen (bei Problemen mobile Daten kurz ausschalten).
4. WLAN, Passwort, Server-Adresse und `STATION_SCHLUESSEL` eintragen. Am besten die HTTPS-Adresse des
   Reverse Proxys nehmen (z. B. `https://wetter.example.com`), im Heimnetz geht auch `http://192.168.1.50:3000`.
5. Die Station startet neu. Im seriellen Monitor muss am Ende „Gesendet“ stehen.

**Später ändern:** BOOT-Taste im laufenden Betrieb 3 Sekunden halten.

### HTTPS

Bei einer Adresse mit `https://` prüft die Station das Zertifikat: Es muss zur Domain passen und von einer
allgemein anerkannten Stelle stammen (z. B. Let's Encrypt). Sonst sendet sie nichts, auch nicht den Schlüssel.
Selbst signierte Zertifikate funktionieren deshalb nicht. Das Ablaufdatum prüft sie nicht, weil sie keine Uhr hat.
Mit `http://` gehen Messwerte und Schlüssel unverschlüsselt durchs Netz.

### Wo das Passwort liegt

Das Einrichtungs-WLAN ist mit WPA2 und einem jedes Mal neuen Zufallspasswort verschlüsselt. Gespeichert
wird im internen Speicher (NVS) des ESP32, und das WLAN-Passwort wird nie ausgegeben oder angezeigt.
Der Speicher selbst ist nicht verschlüsselt: Wer das Board in der Hand hat, kann ihn über USB auslesen.
Dagegen hilft nur die Flash-Verschlüsselung von Espressif, die sich nicht rückgängig machen lässt.
Vor dem Weitergeben des Boards deshalb alles löschen: **Tools > Erase All Flash Before Sketch Upload**
auf „Enabled“ stellen und einmal hochladen.

Startet der Upload nicht: BOOT gedrückt halten, kurz RESET drücken, BOOT loslassen, neu hochladen.

## Sensor anschließen

| BMP280 | ESP32-S3 |
|---|---|
| VCC / VIN | 3V3 (nicht 5 V) |
| GND | GND |
| SDA | GPIO 15 |
| SCL | GPIO 16 |

Andere Pins gehen auch: `PIN_SDA` und `PIN_SCL` in `wetterstation.ino` anpassen und neu hochladen.
Ohne Sensor lässt sich dort mit `SENSOR_SIMULIEREN 1` zum Testen ein erfundener Verlauf senden.

Der Server kann erfundene Werte des ESP32 nicht von echten unterscheiden. In den ersten drei Stunden
nach dem Umstellen ist der Drucktrend deshalb noch nicht aussagekräftig.
