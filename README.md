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
