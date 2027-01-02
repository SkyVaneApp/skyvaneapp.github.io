# SkyVane-Website — Übergabe

## Stand 02.01.2027, nach Kontaktformular live (Commit 46512ef)

**Zuletzt erledigt**
- Startseite `docs/index.html` zweisprachig DE/EN, Flaggen oben rechts (SVG), Wahl gemerkt unter `fc-lang` wie auf den FlightCoach-Seiten.
- FlightCoach-Seiten: Flaggen als SVG statt Emoji (Windows zeigt keine Flaggen-Emoji), Kopfzeile bricht schmal um (Quelle `FlightCoach/tools/marketing_pages.py`).
- Worker `skyvane-contact` unter https://kontakt.skyvane.app/ (`workers/contact/`), Empfänger `TO` gesetzt, Test-Mail zugestellt.
- Impressum-Vorlage `impressum/index.html` (DE/EN, Kontaktformular), bewusst außerhalb von `docs/`. Ausnahme Klarname steht in `policies.md`.

**Wartet auf Antwort / auf ihn**
- c/o-Anschrift buchen (Empfehlung: Postflex, ca. 165 € netto im 1. Jahr) und dann Name wie im Impressum + c/o-Firma + Straße + PLZ/Ort nennen. Erinnerung: Mo 04.01.2027 10:00.

**Offen (sobald die Angaben da sind)**
- Platzhalter `{{NAME}}`, `{{CO_FIRMA}}`, `{{STRASSE}}`, `{{PLZ_ORT}}` füllen → `docs/impressum/index.html`.
- Link „Impressum“ in die Fußzeile der Startseite und in `tools/umschreiben.py` (FOOT), dann `tools/seiten.sh` für alle App-Repos neu laufen lassen; FlightCoach-Seiten aus `marketing_pages.py` ebenfalls.
- Commit mit `ALLOW_PRIVATE=1` (Name steht drin), danach prüfen: `/impressum/` 200, Formular schickt.

**Bekannte Grenzen**
- Keine eigene Datenschutzseite für skyvane.app selbst; das Formular hat einen Satz dazu unter dem Senden-Knopf.

**Nächster Schritt:** mit Name und c/o-Anschrift das Impressum live schalten und in alle Fußzeilen verlinken.
