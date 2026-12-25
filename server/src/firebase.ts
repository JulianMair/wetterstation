// Verschickt Push-Nachrichten über Firebase Cloud Messaging (HTTP v1).
// Doku: https://firebase.google.com/docs/cloud-messaging/send/v1-api
import { sign } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";

export interface Nachricht {
  titel: string;
  text: string;
}

/** "ungueltig" heißt: Die App wurde deinstalliert oder der Token ist abgelaufen. */
export type Sendeergebnis = "gesendet" | "ungueltig";
export type Sender = (token: string, nachricht: Nachricht) => Promise<Sendeergebnis>;

interface Dienstkonto {
  project_id: string;
  client_email: string;
  private_key: string;
}

/** Muss zum Kanal passen, den die App anlegt (app/src/push.ts). */
const KANAL = "empfehlung";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ZEITLIMIT = 10_000;

/** Liest den Dienstkonto-Schlüssel aus Firebase. Ohne Datei bleibt Push ausgeschaltet. */
export function ladeSender(pfad: string): Sender | null {
  if (!existsSync(pfad)) return null;
  const konto = JSON.parse(readFileSync(pfad, "utf8")) as Partial<Dienstkonto>;
  if (!konto.project_id || !konto.client_email || !konto.private_key) {
    throw new Error(`${pfad} ist kein Firebase-Dienstkonto (project_id, client_email oder private_key fehlt).`);
  }
  return erstelleSender(konto as Dienstkonto);
}

export function erstelleSender(konto: Dienstkonto, hole: typeof fetch = fetch): Sender {
  let zugang = { token: "", gueltigBis: 0 };

  async function zugangstoken(): Promise<string> {
    if (Date.now() < zugang.gueltigBis) return zugang.token;
    const antwort = await hole(TOKEN_URL, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: signiertesJwt(konto),
      }),
      signal: AbortSignal.timeout(ZEITLIMIT),
    });
    if (!antwort.ok) throw new Error(`Firebase-Anmeldung fehlgeschlagen (${antwort.status}): ${await antwort.text()}`);
    const daten = (await antwort.json()) as { access_token: string; expires_in: number };
    // Eine Minute Reserve, damit der Token nicht während des Sendens abläuft.
    zugang = { token: daten.access_token, gueltigBis: Date.now() + (daten.expires_in - 60) * 1000 };
    return zugang.token;
  }

  return async (token, nachricht) => {
    const antwort = await hole(`https://fcm.googleapis.com/v1/projects/${konto.project_id}/messages:send`, {
      method: "POST",
      headers: { Authorization: `Bearer ${await zugangstoken()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        message: {
          token,
          notification: { title: nachricht.titel, body: nachricht.text },
          android: { priority: "HIGH", notification: { channel_id: KANAL } },
        },
      }),
      signal: AbortSignal.timeout(ZEITLIMIT),
    });
    if (antwort.ok) return "gesendet";
    const fehler = await antwort.text();
    if (fehler.includes("UNREGISTERED")) return "ungueltig";
    throw new Error(`Firebase lehnt die Nachricht ab (${antwort.status}): ${fehler}`);
  };
}

function signiertesJwt(konto: Dienstkonto): string {
  const jetzt = Math.floor(Date.now() / 1000);
  const teil = (inhalt: object) => Buffer.from(JSON.stringify(inhalt)).toString("base64url");
  const inhalt = `${teil({ alg: "RS256", typ: "JWT" })}.${teil({
    iss: konto.client_email,
    scope: "https://www.googleapis.com/auth/firebase.messaging",
    aud: TOKEN_URL,
    iat: jetzt,
    exp: jetzt + 3600,
  })}`;
  return `${inhalt}.${sign("RSA-SHA256", Buffer.from(inhalt), konto.private_key).toString("base64url")}`;
}
