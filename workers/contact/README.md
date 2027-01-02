# Kontaktformular (Cloudflare Worker `skyvane-contact`, https://kontakt.skyvane.app/)

Nimmt das Formular des Impressums an und schickt es per Email Routing (Bindung `send_email` `MAIL`) als Mail. Speichert nichts.
Honigtopf-Feld `website` und Mindestzeit 3 s gegen Bots; Antwort-an = Adresse des Absenders.

- Variable `TO`: Empfänger. Muss in Cloudflare → Email → Email Routing → *Destination addresses* **bestätigt** sein
  (das Postfach, auf das info@skyvane.app weiterleitet; gesetzt seit 02.01.2027, Test-Mail zugestellt). Fehlt sie, versucht der Worker info@skyvane.app — das lehnt
  Cloudflare ab („destination address is not a verified address“).
- Variable `FROM`: Absender auf skyvane.app, Standard `kontakt@skyvane.app`.
- Hochladen: `PUT /accounts/$CF_ACCOUNT_ID/workers/scripts/skyvane-contact` (multipart, `main_module` worker.js,
  Bindung `{"type":"send_email","name":"MAIL"}` plus `{"type":"plain_text","name":"TO","text":"…"}`), Token in
  `/Users/arnulf/.config/cloudflare/skyvane-stats.env`. Adresse per `PUT /accounts/…/workers/domains`.
