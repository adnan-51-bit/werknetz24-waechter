# werknetz24-waechter

Externer Wächter für werknetz24.de und sichtbar-lokal.de. Er läuft bei GitHub, also außerhalb der überwachten Seiten, und meldet sich, wenn eine Adresse nicht so antwortet wie erwartet.

**Keine Secrets, nur öffentliche GET-Aufrufe ohne Anmeldung.** Es werden keine Daten gesendet und keine Antwortinhalte ausgegeben. Dieses Repo ist öffentlich, auch die Lauf-Protokolle.

## Geprüfte Adressen

| Adresse | Soll | Bedeutung |
|---|---|---|
| `https://werknetz24.de/` | 200 | Startseite ist erreichbar |
| `https://werknetz24.de/admin-zentrale.html` | 308, nach den Weiterleitungen 200 auf `/admin-login` | Zentrale ist ohne Anmeldung gesperrt |
| `https://werknetz24.de/api/customers` | 401 | Schnittstelle läuft und verlangt Anmeldung |
| `https://werknetz24.de/api/stripe-webhook` | 405 | Schnittstelle läuft und lehnt GET ab |
| `https://werknetz24.de/api/inquiries` | 401 | Schnittstelle läuft und verlangt Anmeldung |
| `https://sichtbar-lokal.de/` | 200 | Startseite ist erreichbar |
| `https://sichtbar-lokal.de/impressum` | 200 | Impressum ist erreichbar |

Eine 200 bei `api/customers` oder `api/inquiries` oder eine Zentrale ohne Weiterleitung zur Anmeldung gilt ebenfalls als Fehler.

## Ablauf

- Alle 15 Minuten (`*/15 * * * *`, UTC), zusätzlich von Hand startbar.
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
