# Smarte Wetterstation

Ein ESP32-S3 misst Temperatur und Luftdruck, ein eigener Server leitet daraus eine Kleidungsempfehlung ab,
und eine Android-App zeigt sie an. Auf Wunsch kommt sie täglich als Nachricht aufs Handy.

    BMP280 → ESP32-S3 → Server (Docker) → Android-App
                                └→ Firebase → tägliche Nachricht

| Ordner | Inhalt | Technik |
|---|---|---|
| [`esp32/`](esp32/README.md) | Firmware der Station | Arduino C++ |
| [`server/`](server/README.md) | API, Datenbank und Kleidungsregeln | Node.js, TypeScript, SQLite, Docker |
| [`app/`](app/README.md) | Android-App | React Native, Expo |

## Zeichnungen

| Zeichnung | Ansehen | Bearbeiten |
|---|---|---|
| Systemarchitektur mit allen Komponenten | [im Browser](https://viewer.diagrams.net/?url=https%3A%2F%2Fraw.githubusercontent.com%2FJulianMair%2Fwetterstation%2Fmain%2Fzeichnungen%2FAbb1_Systemarchitektur.drawio) | [`Abb1_Systemarchitektur.drawio`](zeichnungen/Abb1_Systemarchitektur.drawio) |
| Anschluss des BMP280 an den ESP32-S3 | [im Browser](https://viewer.diagrams.net/?url=https%3A%2F%2Fraw.githubusercontent.com%2FJulianMair%2Fwetterstation%2Fmain%2Fzeichnungen%2FAbb2_Anschluss_Sensor.drawio) | [`Abb2_Anschluss_Sensor.drawio`](zeichnungen/Abb2_Anschluss_Sensor.drawio) |
| Vom Messwert zur Kleidungsempfehlung | [im Browser](https://viewer.diagrams.net/?url=https%3A%2F%2Fraw.githubusercontent.com%2FJulianMair%2Fwetterstation%2Fmain%2Fzeichnungen%2FAbb3_Entscheidungslogik.drawio) | [`Abb3_Entscheidungslogik.drawio`](zeichnungen/Abb3_Entscheidungslogik.drawio) |

Die Dateien lassen sich mit [draw.io](https://app.diagrams.net) öffnen und ändern.

## Einrichten

1. Server starten und zwei Schlüssel erzeugen: [`server/README.md`](server/README.md)
2. Sensor anschließen, Firmware aufspielen und die Station am Handy einrichten: [`esp32/README.md`](esp32/README.md)
3. App bauen und mit dem Server verbinden: [`app/README.md`](app/README.md)

## Zugangsdaten

Im Repo stehen keine Passwörter oder Schlüssel. Diese Dateien legt man selbst an, sie werden nie hochgeladen:

| Datei | Wofür |
|---|---|
| `server/.env` | Schlüssel für Station und App |
| `firebase.json` | Versand der täglichen Nachricht, liegt nur im Datenordner des Servers |
| `app/google-services.json` | Verbindung der App zu Firebase |

WLAN-Passwort und Server-Adresse gibt man direkt an der Station ein.
