# Wetterstation: Android-App

React Native mit Expo. Fragt den Server nach der Kleidungsempfehlung und meldet das Handy
auf Wunsch für die tägliche Nachricht an.

- **Startseite:** Empfehlung, Temperatur, Luftdruck mit Trend und Messzeitpunkt. Die App fragt beim Öffnen
  und beim Tippen auf „Was soll ich anziehen?“. Ohne Verbindung zeigt sie den letzten bekannten Stand.
- **Einstellungen:** Adresse und Lese-Schlüssel des Servers, tägliche Nachricht mit Uhrzeit.

Adresse und Schlüssel liegen verschlüsselt auf dem Handy.

## Firebase einrichten (nur für die tägliche Nachricht)

1. In der [Firebase-Konsole](https://console.firebase.google.com) ein kostenloses Projekt anlegen.
2. Eine Android-App mit dem Paketnamen `de.wetterstation.app` hinzufügen.
3. `google-services.json` herunterladen und in diesen Ordner legen, **bevor** die App gebaut wird.
4. Den Server einrichten, siehe `server/README.md`.

## Bauen

Braucht Node.js 24 und Android Studio. Der Pfad zum Ordner darf keine Leerzeichen enthalten.

    npm install
    npx expo prebuild --platform android
    export ANDROID_HOME=~/Library/Android/sdk
    export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"
    cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a

Die fertige Datei liegt danach unter `android/app/build/outputs/apk/release/app-release.apk`.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `src/App.tsx` | Wechselt zwischen Startseite und Einstellungen |
| `src/Startseite.tsx`, `src/EinstellungenSeite.tsx` | Oberfläche |
| `src/api.ts` | Anfragen an den Server |
| `src/push.ts` | Erlaubnis und Firebase-Adresse des Handys |
| `src/speicher.ts` | Verschlüsselter Speicher |
| `src/anzeige.ts` | Texte und Farben |
