# SkyVane-Website — Übergabe

## Stand 02.01.2027 12:00, Impressum live

**Erledigt:** Impressum https://skyvane.app/impressum/ mit den Angaben der ripeat UG (haftungsbeschränkt) (Sitz, GF, HRB 30821 P, AG Potsdam)
— Angaben vom Nutzer, statt c/o-Lösung. Alle 34 Seiten unter docs/ mit Fußzeile „ripeat UG …
· Impressum“ (`tools/umschreiben.py`), „Privatperson“ überall durch die UG ersetzt, DSGVO-Verantwortliche = UG mit Anschrift.
FlightCoach-Seiten über `FlightCoach/tools/marketing_pages.py`. Alte Seiten-Repos unter github.com/DeepSkyPlan (15) archiviert,
Pages laufen weiter (geprüft 200). Die c/o-Anschrift (Postflex) ist damit hinfällig.

**Offen:** Quellen in den App-Repos (`appstore/pages/`) sagen noch „Privatperson“ — `umschreiben.py` ersetzt es bei jedem
`seiten.sh`, die Quellen bei Gelegenheit nachziehen. In den Apps selbst (Über/Einstellungen) steht ggf. noch „Privatperson“.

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
