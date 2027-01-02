// Kontaktformular von skyvane.app (Impressum): nimmt das Formular an und schickt es per Cloudflare Email Routing
// als Mail an info@skyvane.app. Nichts wird gespeichert.
// Bindung MAIL (send_email), Variable TO (Empfänger, muss in Email Routing eine bestätigte Zieladresse sein;
// fehlt sie, info@skyvane.app), FROM (Absender auf skyvane.app, Standard kontakt@skyvane.app).
//   POST /   JSON {name, email, message, website (Honigtopf, muss leer sein), t (ms seit dem Laden der Seite)}
import { EmailMessage } from "cloudflare:email";

const ORIGINS = ["https://skyvane.app", "https://www.skyvane.app"];
const cors = (o) => ({
  "Access-Control-Allow-Origin": ORIGINS.includes(o) ? o : ORIGINS[0],
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Vary": "Origin",
});
const json = (o, s, origin) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", ...cors(origin) } });
const oneLine = (s, n) => String(s ?? "").replace(/[\r\n]+/g, " ").trim().slice(0, n);
const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const b64lines = (s) => b64(s).replace(/.{76}/g, "$&\r\n");

export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    if (req.method === "OPTIONS") return new Response(null, { headers: cors(origin) });
    if (req.method !== "POST") return new Response("SkyVane Kontakt", { headers: cors(origin) });

    let d;
    try { d = await req.json(); } catch { return json({ ok: false, error: "bad request" }, 400, origin); }
    const name = oneLine(d.name, 100);
    const email = oneLine(d.email, 200);
    const message = String(d.message ?? "").trim().slice(0, 5000);
    // Honigtopf oder zu schnell abgeschickt: still „ok“, damit Bots nichts lernen.
    if (d.website || Number(d.t) < 3000) return json({ ok: true }, 200, origin);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 5)
      return json({ ok: false, error: "invalid" }, 400, origin);

    const to = env.TO || "info@skyvane.app";
    const from = env.FROM || "kontakt@skyvane.app";
    const subject = `Kontaktformular skyvane.app: ${name || email}`;
    const body = `Name: ${name || "-"}\nE-Mail: ${email}\nSeite: ${oneLine(req.headers.get("Referer"), 300) || "-"}\n\n${message}\n`;
    const raw = [
      `From: SkyVane Kontakt <${from}>`,
      `To: <${to}>`,
      `Reply-To: <${email}>`,
      `Subject: =?UTF-8?B?${b64(subject)}?=`,
      `Date: ${new Date().toUTCString()}`,
      `Message-ID: <${crypto.randomUUID()}@skyvane.app>`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=UTF-8",
      "Content-Transfer-Encoding: base64",
      "",
      b64lines(body),
    ].join("\r\n");
    try {
      await env.MAIL.send(new EmailMessage(from, to, raw));
    } catch (e) {
      return json({ ok: false, error: "send failed" }, 502, origin);
    }
    return json({ ok: true }, 200, origin);
  },
};
