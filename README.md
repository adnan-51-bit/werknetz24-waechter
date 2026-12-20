# werknetz24-waechter

Externer Wächter für werknetz24.de und sichtbar-lokal.de. Er läuft bei GitHub, also außerhalb der überwachten Seiten, schreibt seinen Zustand als `status.json` für das Dashboard und meldet sich nur noch, wenn es nötig ist.

**Nur öffentliche GET-Aufrufe ohne Anmeldung, keine gespeicherten Geheimnisse.** Es werden keine Daten gesendet und keine Antwortinhalte gelesen oder ausgegeben. Der Workflow nutzt nur das eingebaute Lauf-Token von GitHub (`github.token`). Dieses Repo ist öffentlich, auch die Lauf-Protokolle, die Meldungen und die Zustandsdatei. Darin stehen nur Adressen, Statuscodes und Zeiten.

## Warum so viele E-Mails kamen (Ursache, 20.12.2026)

1. `sichtbar-lokal.de` leitet seit einiger Zeit mit 308 auf `www.sichtbar-lokal.de` um (dort 200). Das Soll im alten Wächter stand auf 200 ohne Weiterleitung, jede Prüfung dieser zwei Adressen schlug also dauerhaft fehl.
2. Ein fehlgeschlagener Lauf löste jedes Mal eine GitHub-E-Mail aus, ohne Unterdrückung gleicher Fehler. Im Lauf-Protokoll waren fast alle der letzten 100 Läufe fehlgeschlagen.
3. Die Läufe kamen doppelt: der GitHub-Zeitplan (Minute 7/22/37/52) und ein Handstart von außen genau um :00/:15/:30/:45 (93 Handstarts in rund 23 Stunden). Der externe Auslöser liegt nicht in diesem Repo und wurde nicht verändert.

## Benachrichtigungsregeln

| Zustand | Verhalten |
|---|---|
| Alles ok | Nur Anzeige im Dashboard, keine Meldung. |
| Warnung | Wird im Dashboard gesammelt. Keine Sofortmeldung. |
| Kritischer Fehler (neu) | Sofort genau eine Meldung (GitHub-Issue, GitHub schickt die E-Mail). |
| Derselbe Fehler bleibt | Keine weitere Meldung. Ändert sich der Ist-Wert, gilt es als neuer Fehler. |
| Fehler behoben | Die Meldung wird geschlossen. |
| Tagesbericht | Höchstens eine Meldung pro Tag, am Morgen ab 06:00 UTC, fasst die Ereignisse der Vortage zusammen, nur wenn es welche gab. |

Ein Lauf ist **grün, wenn der Wächter selbst gearbeitet hat**. Ob die Systeme ok sind, steht in `status.json`, in der Zusammenfassung des Laufs und in den Meldungen. Der Lauf schlägt nur fehl, wenn der Wächter selbst nicht arbeiten kann (zum Beispiel Zustand nicht lesbar oder nicht schreibbar) und bei Pull Requests (Probelauf), sobald eine Prüfung abweicht.

Die Schwere je Prüfung (kritisch oder Warnung) ist eine **ANNAHME** und steht in `lib/kern.mjs`. Bitte bestätigen oder ändern.

## Geprüfte Adressen

Fundstellen: privates Repo `werknetz24-landing`, Commit `427fe57875fb9615cfdf479db51676ab1edd563d` (`main`), Schreibweise `Datei:Zeile`.

| Adresse | Soll | Schwere | Beleg |
|---|---|---|---|
| `https://werknetz24.de/` | 200 | kritisch | `index.html` (statische Startseite) |
| `https://werknetz24.de/admin-zentrale.html` | Ende 200 auf `https://werknetz24.de/admin-login` | kritisch | `vercel.json:9` (`cleanUrls`), `middleware.js:40`, `admin-login.html` |
| `https://werknetz24.de/api/customers` | 401 | kritisch | `api/customers.js:218-220` |
| `https://werknetz24.de/api/stripe-webhook` | 405 | Warnung | `api/stripe-webhook.js:38` |
| `https://werknetz24.de/api/inquiries` | 401 | kritisch | `api/inquiries.js:134-135` |
| `https://sichtbar-lokal.de/` | Ende 200 auf `https://www.sichtbar-lokal.de/` | Warnung | Live-Abruf 20.12.2026: 308 auf www, dort 200 (Netlify, fremdes Hosting) |
| `https://sichtbar-lokal.de/impressum` | Ende 200 auf `https://www.sichtbar-lokal.de/impressum` | Warnung | wie oben |

**UNSICHER:** Ob die Weiterleitung von `sichtbar-lokal.de` auf `www` gewollt ist. Wird sie rückgängig gemacht, meldet der Wächter das als Abweichung.

**Weiterleitungen:** Bei Adressen ohne Zielangabe zählt der Statuscode der ersten Antwort. Bei Adressen mit Zielangabe folgt der Wächter den Weiterleitungen (höchstens 5) und prüft Statuscode und Endadresse.

## Zustand für das Dashboard

Jeder Lauf ersetzt die Datei `status.json` auf dem Zweig `status` durch genau einen neuen Commit ohne Verlauf. Inhalt: Zeit der letzten Prüfung, geplante nächste Prüfung, Anzahl Fehler und Warnungen, letzte erfolgreiche Prüfung, letztes kritisches Ereignis, die Regeln und der Stand je Adresse. Der Leser für die Anzeige ist `lib/anzeige.mjs`. Ein fehlender, ungültiger, alter (über 35 Minuten) oder aus der Zukunft stammender Zustand wird nie als grün angezeigt, sondern als „inaktiv“ oder „nicht verfügbar“. Siehe `docs/V2-ANZEIGE.md`.

## Ablauf

- Zeitplan `7,22,37,52 * * * *` (UTC), zusätzlich von Hand und per Handstart von außen startbar, bei jedem Pull Request auf `main` als Probelauf (schreibt nichts, meldet nichts).
- Je Adresse höchstens 15 Sekunden Wartezeit. Bei Abweichung ein zweiter Versuch nach 20 Sekunden.
- Schreibende Läufe laufen nacheinander (eine gemeinsame Gruppe), damit sich zwei Läufe den Zustand nicht überschreiben.
- Rechte des Workflows: `contents: write` (Zustandsdatei auf dem Zweig `status`) und `issues: write` (Meldungen). Die Checkout-Action ist auf einen festen Commit festgelegt.

## Alarm-Test

Actions → `waechter` → „Run workflow“ → `alarm_test` anhaken. Der Wächter legt dann eine Test-Meldung an und schließt sie sofort. So prüfst du, ob die Benachrichtigung ankommt. Der Lauf selbst bleibt grün.

## Lokal prüfen

```
node scripts/waechter.mjs --probe     # misst die echten Adressen, schreibt und meldet nichts
node --test test/                     # Tests gegen lokale Attrappen
```

## Grenzen

Laut [GitHub-Doku zu Auslösern](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) (gelesen am 03.12.2026):

- Zeitgesteuerte Läufe können sich bei hoher Last verspäten, einzelne können ausfallen, besonders zum Stundenbeginn.
- In öffentlichen Repos werden Zeitpläne **automatisch abgeschaltet, wenn 60 Tage lang keine Aktivität im Repo war**. Dann unter Actions wieder einschalten. Die Zustandsdatei schreibt bei jedem Lauf einen neuen Commit auf den Zweig `status`, das zählt als Aktivität (UNSICHER, ob GitHub das so wertet).

Ein Wächter, der nicht läuft, meldet nichts. Darum zeigt das Dashboard einen alten Stand als „inaktiv“. Wer das Dashboard nicht ansieht, merkt den Ausfall trotzdem nicht: ein Wächter für den Wächter fehlt (offener Punkt).

Die Meldungen kommen als GitHub-Benachrichtigung. Ob und wohin die E-Mail geht, hängt von den Benachrichtigungseinstellungen des GitHub-Kontos ab (UNSICHER, nicht geprüft).

Kosten: Standard-Runner sind laut [GitHub-Doku zur Abrechnung](https://docs.github.com/en/billing/concepts/product-billing/github-actions) in öffentlichen Repos kostenlos.

## Hintergrund

Option A aus dem Agenten-Katalog im (privaten) Haupt-Repo, am 03.12.2026 freigegeben. Umstellung auf Dashboard-Check am 20.12.2026.
