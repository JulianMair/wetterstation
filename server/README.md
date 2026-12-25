# Wetterstation: Server

API, SQLite-Datenbank und Kleidungsregeln in einem Docker-Container.

## Starten

1. Ordner auf den Server kopieren (ohne `node_modules`) und dort hineinwechseln.
2. `cp .env.example .env`, dann zwei verschiedene Schlüssel eintragen (je einmal `openssl rand -hex 32`).
3. `docker compose up -d --build`
4. `curl http://localhost:3000/health` antwortet mit `{"status":"ok"}`.

## Unraid

Unter **Docker > Add Container** (oben „Advanced View“ einschalten):

| Feld | Wert |
|---|---|
| Name | `wetterstation` |
| Repository | `julianmair/wetterstation-server:latest` |
| Extra Parameters | `--user 99:100` |
| Port | Container `3000`, Host `3000` (oder ein freier Port) |
| Path | Container `/daten`, Host `/mnt/user/appdata/wetterstation` |
| Variable | `STATION_SCHLUESSEL` = erster Schlüssel |
| Variable | `LESE_SCHLUESSEL` = zweiter Schlüssel |

Die Schlüssel erzeugt das Unraid-Terminal mit `openssl rand -hex 32` (zweimal ausführen).
Meldet das Log, dass sich die Datenbank nicht öffnen lässt, gehört der Ordner dem falschen Benutzer:
`chown 99:100 /mnt/user/appdata/wetterstation`

Zum Testen ohne Sensor in der Konsole des Containers: `node src/simulation.ts regen`

## Ohne Sensor testen

    docker compose exec api node src/simulation.ts regen

Szenarien: `frost`, `herbst`, `regen`, `sommer`. Mit `aus` werden die simulierten Werte gelöscht.
Sobald ein echter Messwert ankommt, verschwinden sie von selbst. Nach 30 Minuten gelten sie als
veraltet, dann das Szenario einfach neu starten.

    curl -H "Authorization: Bearer LESE_SCHLUESSEL" http://localhost:3000/api/empfehlung

## Tägliche Push-Nachricht

Der Server verschickt sie selbst über Firebase. Ohne `firebase.json` läuft alles andere normal weiter.

1. In der [Firebase-Konsole](https://console.firebase.google.com) das Projekt der App öffnen (siehe `app/README.md`).
2. **Projekteinstellungen > Dienstkonten > Neuen privaten Schlüssel generieren**.
3. Die Datei in `firebase.json` umbenennen und in den Datenordner legen:
   - Unraid: `/mnt/user/appdata/wetterstation/firebase.json`, danach `chown 99:100` auf die Datei
   - Docker Compose: `docker compose cp firebase.json api:/daten/firebase.json`
4. Container neu starten. Im Log steht dann „Push ist eingerichtet“.

Mit `firebase.json` kann jeder Nachrichten an die App schicken: nicht weitergeben oder hochladen.
Die Uhrzeit stellt man in der App ein, sie gilt in der Zeitzone aus `ZEITZONE` (Standard: `Europe/Berlin`).
War der Server zu der Uhrzeit aus, holt er die Nachricht bis zu eine Stunde lang nach.

## Zugriff von unterwegs (Reverse Proxy)

Die App erreicht den Server sonst nur im Heimnetz. Push-Nachrichten brauchen keinen Zugriff von außen.

- Eigene Subdomain anlegen, z. B. `wetter.example.de`, und auf `http://UNRAID-IP:3000` weiterleiten.
  Ein Unterpfad wie `example.de/wetter` funktioniert nicht.
- Gültiges HTTPS-Zertifikat verwenden und HTTP auf HTTPS umleiten.
- Keine zusätzliche Anmeldung davorschalten (Basic Auth, Authelia): Die App schickt ihren Schlüssel
  im Header `Authorization`, der Proxy muss ihn unverändert weitergeben.
- Port 3000 nicht im Router freigeben, nur den Proxy.

In der App dann `https://wetter.example.de` eintragen. Der ESP32 kann dieselbe Adresse nutzen, dann sind auch
seine Messwerte und sein Schlüssel verschlüsselt unterwegs.

Ohne Schlüssel antwortet von außen nur `/health`.

## API

| Anfrage | Schlüssel | Zweck |
|---|---|---|
| `GET /health` | keiner | Läuft der Server? |
| `POST /api/messwerte` | Station | Messwert speichern: `{"temperatur": 4.2, "luftdruck": 1003.5}` |
| `GET /api/empfehlung` | Lesen | Aktuelle Werte und Empfehlung |
| `GET /api/messwerte?stunden=24` | Lesen | Verlauf, höchstens 168 Stunden |
| `PUT /api/push` | Lesen | Handy anmelden: `{"token": "…", "uhrzeit": "07:00"}` |
| `DELETE /api/push` | Lesen | Handy abmelden: `{"token": "…"}` |
| `POST /api/push/test` | Lesen | Aktuelle Empfehlung sofort schicken: `{"token": "…"}` |

Der Schlüssel steht im Header `Authorization: Bearer <schlüssel>`.

Antwort von `/api/empfehlung`:

    {
      "status": "ok",                  // oder "veraltet", "keine_daten"
      "empfehlung": "Pullover und Regenschutz",  // null, wenn status nicht "ok" ist
      "temperatur": 14,
      "luftdruck": 1005,
      "druckaenderung3h": -4.5,        // null, solange kein Wert von vor 3 Stunden da ist
      "drucktrend": "fallend",         // "steigend", "gleichbleibend", "unbekannt"
      "regenschutz": true,
      "gemessenAm": "2026-12-22T07:00:00.000Z"
    }

## Regeln

| Temperatur | Kleidung |
|---|---|
| unter 5 °C | Winterjacke |
| 5 bis unter 12 °C | Übergangsjacke |
| 12 bis unter 18 °C | Pullover |
| ab 18 °C | T-Shirt |

Ist der Luftdruck in 3 Stunden um mindestens 2 hPa gefallen, kommt Regenschutz dazu.
Die Grenzen stehen in `src/regeln.ts`.

## Entwickeln

Braucht Node.js 24: `npm install`, `npm test`, `npm run typecheck`.
