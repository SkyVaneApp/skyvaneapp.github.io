# Zähler und Cockpit aller Apps (Cloudflare Worker + D1)

Zählt Downloads der Android-Test-APKs und App-Starts (iOS und Android, zufällige Kennung je Installation, Kanal
App Store/TestFlight). Auf einer verborgenen Seite das Cockpit aller Apps mit App-Store-/TestFlight-Daten, die
`SkyVaneApp/cockpit` (`tools/collect.py`) in die Tabellen `meta` und `asc_daily` schreibt. Gespeichert: Zeit, Art,
App, Kennung, Fassung, Kanal — keine IP, kein Standort, keine Inhalte.

Hochladen: `PUT …/workers/scripts/skyvane-stats` mit Metadaten `keep_bindings: ["secret_text"]` (behält `STATS_KEY` und `COCKPIT_AUTH`).

Zugangsschutz: Geheimnis `COCKPIT_AUTH` = `benutzer:passwort` (Basic Auth vor `/s/…`; Werte nur im privaten Repo `SkyVaneApp/cockpit`).
Setzen: `PUT …/workers/scripts/skyvane-stats/secrets` mit `{"name":"COCKPIT_AUTH","text":"…","type":"secret_text"}`.

## Stand

Eingerichtet am 28.11.2026 über die API: D1 `skyvane-stats`, Worker `skyvane-stats`, Adresse `stats.skyvane.app`.
Code ändern und neu hochladen geht nur mit einem neuen API-Token (Workers Scripts, D1, Workers Routes, DNS: Edit).

## Einrichten von Hand (falls neu nötig, im Cloudflare-Dashboard, Konto mit skyvane.app)

1. **D1 anlegen:** Workers & Pages → D1 → *Create* → Name `skyvane-stats` → Reiter *Console* → Inhalt von
   `schema.sql` einfügen → *Execute*.
2. **Worker anlegen:** Workers & Pages → *Create* → *Worker* → Name `skyvane-stats` → *Deploy* → *Edit code* →
   Inhalt von `worker.js` einfügen → *Deploy*.
3. **Bindungen:** Worker → Settings → *Bindings* → *Add* → D1 database → Variable `DB` → `skyvane-stats`.
   Settings → *Variables and Secrets* → *Add* → Typ *Secret*, Name `STATS_KEY`, Wert = der Schlüssel aus dem Chat.
4. **Adresse:** Worker → Settings → *Domains & Routes* → *Add* → *Custom domain* → `stats.skyvane.app`.

Danach:
- Testseite zeigt „… Downloads“ unter dem Knopf, jeder Klick zählt.
- Die App (ab 0.6) meldet jeden Start an `https://stats.skyvane.app/ping` (abschaltbar in den Einstellungen).
- Cockpit: `https://stats.skyvane.app/s/<STATS_KEY>` (alle Apps), `?app=<slug>` Einzelheiten. Link im privaten Repo `SkyVaneApp/cockpit`.

Prüfen: `curl -s https://stats.skyvane.app/count` → `{"downloads":…}`.
