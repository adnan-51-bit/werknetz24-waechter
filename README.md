# werknetz24-waechter

Externer Wächter für werknetz24.de und sichtbar-lokal.de. Er läuft bei GitHub, also außerhalb der überwachten Seiten, und meldet sich, wenn eine Adresse nicht so antwortet wie erwartet.

**Keine Secrets, nur öffentliche GET-Aufrufe ohne Anmeldung.** Es werden keine Daten gesendet und keine Antwortinhalte ausgegeben. Dieses Repo ist öffentlich, auch die Lauf-Protokolle.

## Geprüfte Adressen

Fundstellen: privates Repo `werknetz24-landing`, Commit `427fe57875fb9615cfdf479db51676ab1edd563d` (`main`), Schreibweise `Datei:Zeile`.

| Adresse | Soll | Beleg |
|---|---|---|
| `https://werknetz24.de/` | 200 | `index.html` (statische Startseite) |
| `https://werknetz24.de/admin-zentrale.html` | Ende 200 auf `https://werknetz24.de/admin-login` | `vercel.json:9` (`cleanUrls`), `middleware.js:40` (Weiterleitung ohne Anmeldung), `admin-login.html` |
| `https://werknetz24.de/api/customers` | 401 | `api/customers.js:218-220` |
| `https://werknetz24.de/api/stripe-webhook` | 405 | `api/stripe-webhook.js:38` |
| `https://werknetz24.de/api/inquiries` | 401 | `api/inquiries.js:134-135` |
| `https://sichtbar-lokal.de/` | Ende 200 auf `https://www.sichtbar-lokal.de/` | Live-Abruf 24.12.2026: 308 auf `www`, dort 200, Seite „Sichtbar Lokal“ (fremdes Hosting, kein Repo-Code) |
| `https://sichtbar-lokal.de/impressum` | Ende 200 auf `https://www.sichtbar-lokal.de/impressum` | wie oben |
| `https://werknetz-lokal.de/` | Ende 200 auf `https://www.werknetz-lokal.de/` | Live-Abruf 24.12.2026: 308 auf `www`, dort 200, Seite „Werknetz Lokal“ |

**Fehlalarm 24.12.2026:** `sichtbar-lokal.de` leitet seit einiger Zeit mit 308 auf `www.sichtbar-lokal.de` um. Das alte Soll „200 ohne Weiterleitung“ schlug deshalb bei jedem Lauf fehl. Jetzt zählt die Endadresse. Fällt die Weiterleitung weg oder zeigt sie woandershin, wird der Lauf weiterhin rot. **UNSICHER:** Die Seiten setzen als Canonical die Adresse ohne `www`, die selbst auf `www` umleitet. Welche Adresse die Hauptadresse sein soll, ist beim Betreiber der Seiten zu klären. Wird die Umleitung umgedreht, meldet der Wächter das als Abweichung.

**Weiterleitungen:** Bei Adressen ohne Zielangabe zählt der Statuscode der ersten Antwort. Bei Adressen mit Zielangabe (`admin-zentrale.html`, `sichtbar-lokal.de`, `werknetz-lokal.de`) folgt der Wächter den Weiterleitungen (`curl -L`) und prüft nur das Ende: Statuscode 200 auf genau der Zieladresse. Beobachtete Kette (03.12.2026): 308 nach `/admin-zentrale`, 307 nach `/admin-login.html`, 308 nach `/admin-login`, 200.

Eine 200 bei `api/customers` oder `api/inquiries` oder eine Zentrale ohne Weiterleitung zur Anmeldung gilt ebenfalls als Fehler.

## Ablauf

- Alle 15 Minuten, zu den Minuten 7/22/37/52 (`7,22,37,52 * * * *`, UTC), zusätzlich von Hand startbar und bei jedem Pull Request auf `main` (normale Prüfung, ohne Alarm-Test).
- Der Workflow hat keine Rechte (`permissions: {}`), nutzt keine Secrets, keinen Checkout und keine Actions.
- Je Adresse höchstens 15 Sekunden Wartezeit. Bei Abweichung ein zweiter Versuch nach 20 Sekunden.
- Die Zusammenfassung des Laufs zeigt Zeit, Adresse, Soll, Ist und Ergebnis.
- Bei mindestens einem Fehler schlägt der Lauf fehl. GitHub benachrichtigt dann den Benutzer, der den Zeitplan angelegt oder zuletzt geändert hat, sofern er Benachrichtigungen für GitHub Actions eingeschaltet hat.

## Alarm-Test

Actions → `waechter` → "Run workflow" → `alarm_test` anhaken. Der Lauf schlägt dann absichtlich fehl mit "ALARM-TEST – kein echter Ausfall". So prüfst du, ob die Benachrichtigung ankommt.

## Grenzen

Laut [GitHub-Doku zu Auslösern](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows) (gelesen am 03.12.2026):

- Zeitgesteuerte Läufe können sich bei hoher Last verspäten, einzelne können ausfallen, besonders zum Stundenbeginn.
- In öffentlichen Repos werden Zeitpläne **automatisch abgeschaltet, wenn 60 Tage lang keine Aktivität im Repo war**. Dann unter Actions wieder einschalten.

Ein Wächter, der nicht läuft, meldet nichts. Später prüft der Register-Agent "letzter Wächter-Lauf zu alt". Bis dahin prüft das niemand.

Kosten: Standard-Runner sind laut [GitHub-Doku zur Abrechnung](https://docs.github.com/en/billing/concepts/product-billing/github-actions) in öffentlichen Repos kostenlos.

## Hintergrund

Option A aus dem Agenten-Katalog im (privaten) Haupt-Repo, am 03.12.2026 freigegeben.
