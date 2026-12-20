# Anzeige im V2-Cockpit (Vorbereitung, nichts in V2 geändert)

Der Auftrag verlangt die Anzeige im V2-Cockpit und verbietet zugleich Änderungen an anderen Repositories. Deshalb liegt hier nur die Lieferseite des Wächters. Die V2-Seite wird erst nach Freigabe gebaut.

## Quelle

Datei `status.json` auf dem Zweig `status` dieses Repos (öffentlich, nur Adressen, Statuscodes und Zeiten). Lesen serverseitig in V2, nie im Browser:

- GitHub-Schnittstelle: `GET /repos/adnan-51-bit/werknetz24-waechter/contents/status.json?ref=status` mit `Accept: application/vnd.github.raw` (immer aktuell, ohne Token auf 60 Anfragen pro Stunde je IP begrenzt).
- Alternativ `raw.githubusercontent.com` (kann bis zu 5 Minuten alte Stände liefern).

## Auswertung

`bewerteStatus(quelle, jetzt)` aus `lib/anzeige.mjs` (reine Funktion, ohne Abhängigkeiten, kann in V2 kopiert werden):

| Feld der Antwort | Bedeutung für die Anzeige |
|---|---|
| `wachter` | `aktiv`, `inaktiv` (letzter Stand älter als 35 Minuten) oder `nicht-verfuegbar` (Datei fehlt, nicht lesbar, ungültig, Zeit in der Zukunft) |
| `ampel` | `gruen` nur bei aktivem Wächter ohne Fehler und Warnungen, sonst `gelb` oder `rot`. Ausfall ist immer `rot`. |
| `letztePruefung`, `naechstePruefung` | Zeit der letzten Prüfung, geplante nächste Prüfung |
| `fehler`, `warnungen` | Anzahl aktueller kritischer Fehler und Warnungen |
| `letztesKritischesEreignis` | Zeit, Prüfung, Ist-Wert, Status offen oder behoben |
| `regeln` | Benachrichtigungsregeln als Text |
| `systeme` | Stand je überwachter Adresse (Soll, Ist, Ergebnis, seit wann) |

Ist die Quelle nicht erreichbar (V2 kann GitHub nicht lesen), muss V2 `bewerteStatus(null)` aufrufen: Ergebnis ist `nicht-verfuegbar` und `rot`. Ein nicht lesbarer Zustand darf nie als grün erscheinen.

## Offen vor dem Bau

- Freigabe, in V2 (`werknetz-v2-web`) eine Seite „Wächter“ zu ergänzen.
- Entscheidung, ob V2 `lib/anzeige.mjs` kopiert oder der Wächter ein Paket bereitstellt (Empfehlung: kopieren, keine gemeinsame Abhängigkeit zwischen den Repos).
