// Zähler und Cockpit aller SkyVane-Apps: Downloads der Android-Test-APKs, App-Starts (iOS und Android) und
// die Übersicht aller Apps (App Store, TestFlight, Android) auf einer verborgenen Seite.
// Cloudflare Worker mit D1-Datenbank (Bindung DB) und den Geheimnissen STATS_KEY und COCKPIT_AUTH ("benutzer:passwort",
// Basic Auth vor dem Cockpit; fehlt es, gilt nur der Schlüssel im Pfad).
//   POST /dl?app=…        Download (die Testseite meldet den Klick per sendBeacon)
//   GET  /count?app=…     {"downloads": n} — für die Anzeige auf der Testseite
//   POST /ping            App-Start: {"app":"flightcoach-ios","id":"<zufällige Kennung>","v":"1.5 (34)","ch":"testflight"}
//                         ch: appstore | testflight | debug (iOS); fehlt bei Android (= Test-APK)
//   GET  /s/<STATS_KEY>             Cockpit: alle Apps
//   GET  /s/<STATS_KEY>?app=<slug>  Einzelheiten einer App (auch alte Kennung wie flightcoach-android)
// Gespeichert wird nur: Zeit, Art, App, zufällige Kennung, Fassung, Kanal (keine IP, kein Standort, keine Inhalte).
// App-Store-/TestFlight-Daten schreibt SkyVaneApp/cockpit (tools/collect.py) in die Tabellen meta und asc_daily.

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json", ...CORS } });
const clean = (s, n) => String(s ?? "").replace(/[^\w .()\-]/g, "").slice(0, n);
const DAY = 864e5;

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    const now = Date.now();

    if (url.pathname === "/dl" && req.method === "POST") {
      const app = clean(url.searchParams.get("app") || "flightcoach-android", 40);
      await env.DB.prepare("INSERT INTO events (ts, kind, app, uid, version) VALUES (?, 'download', ?, NULL, NULL)").bind(now, app).run();
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname === "/count") {
      const app = clean(url.searchParams.get("app") || "flightcoach-android", 40);
      const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE kind = 'download' AND app = ?").bind(app).first();
      return json({ downloads: r?.n ?? 0 });
    }

    if (url.pathname === "/ping" && req.method === "POST") {
      let b = {};
      try { b = await req.json(); } catch (_) { return json({ ok: false }, 400); }
      const id = clean(b.id, 40);
      if (id.length < 8) return json({ ok: false }, 400);
      const ch = clean(b.ch, 12).toLowerCase() || null;
      await env.DB.prepare("INSERT INTO events (ts, kind, app, uid, version, channel) VALUES (?, 'start', ?, ?, ?, ?)")
        .bind(now, clean(b.app || "flightcoach-android", 40), id, clean(b.v, 20), ch).run();
      return json({ ok: true });
    }

    const m = url.pathname.match(/^\/s\/([\w-]+)$/);
    if (m && env.STATS_KEY && m[1] === env.STATS_KEY) {
      if (env.COCKPIT_AUTH && !authorized(req, env.COCKPIT_AUTH))
        return new Response("Anmeldung nötig", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="SkyVane Cockpit", charset="UTF-8"', "Cache-Control": "no-store" } });
      const apps = await loadApps(env);
      const q = url.searchParams.get("app");
      const html = q ? await detail(env, apps, q, m[1]) : await overview(env, apps, m[1]);
      return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
    }

    return new Response("SkyVane", { status: 404 });
  },
};

// Basic Auth: Vergleich in konstanter Zeit über die ganze Zeichenkette.
function authorized(req, expected) {
  const h = req.headers.get("Authorization") || "";
  if (!h.startsWith("Basic ")) return false;
  let got = "";
  try { got = new TextDecoder().decode(Uint8Array.from(atob(h.slice(6).trim()), (c) => c.charCodeAt(0))); } catch (_) { return false; }
  let diff = got.length ^ expected.length;
  for (let i = 0; i < Math.max(got.length, expected.length); i++) diff |= (got.charCodeAt(i) || 0) ^ (expected.charCodeAt(i) || 0);
  return diff === 0;
}

// ---------- Daten ----------

async function loadApps(env) {
  let apps = [], ts = 0;
  try {
    const r = await env.DB.prepare("SELECT v, ts FROM meta WHERE k = 'apps'").first();
    if (r) { apps = JSON.parse(r.v); ts = r.ts; }
  } catch (_) { /* Tabelle fehlt noch: nur die Zähler */ }
  const known = new Set(apps.flatMap((a) => pings(a)));
  const seen = (await env.DB.prepare("SELECT DISTINCT app FROM events").all()).results.map((r) => r.app);
  for (const p of seen) if (!known.has(p)) apps.push({ slug: p, name: p, android: { ping: p } });
  apps.collectedAt = ts;
  return apps;
}

const pings = (a) => [a.ios?.ping, a.android?.ping].filter(Boolean);

// Kanal eines Ereignisses: iOS meldet ch, Android-Test-APK nicht.
const CH = { appstore: "App Store", testflight: "TestFlight", android: "Android", debug: "Entwicklung" };
const COLOR = { appstore: "#5bd37a", testflight: "#6aa8ff", android: "#ffb347", debug: "#9aa3b2", dl: "#c792ea", asdl: "#3fd0c9" };
const chOf = (app, ch) => ch || (app.endsWith("-android") ? "android" : "appstore");

// ---------- Hilfen ----------

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmt = new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
const when = (t) => (t ? fmt.format(new Date(t)).replace(",", "") : "–");
const dmy = (s) => (s ? `${s.slice(8, 10)}.${s.slice(5, 7)}.${s.slice(2, 4)}` : "–");
const ago = (t, now) => {
  if (!t) return "–";
  const h = (now - t) / 36e5;
  return h < 1 ? `vor ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `vor ${Math.round(h)} h` : `vor ${Math.round(h / 24)} T`;
};
const n = (v) => (v == null ? "–" : Number(v).toLocaleString("de-DE"));
const days = (k) => Array.from({ length: k }, (_, i) => new Date(Date.now() - (k - 1 - i) * DAY).toISOString().slice(0, 10));
const link = (href, text) => (href ? `<a href="${esc(href)}" target="_blank" rel="noopener">${esc(text)}</a>` : "");

const CSS = `
:root{--bg:#0d1220;--card:#151b2c;--line:#252c3c;--dim:#9aa3b2;--fg:#e8e6e1}
*{box-sizing:border-box}body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:1180px;margin:28px auto;padding:0 16px;background:var(--bg);color:var(--fg)}
a{color:#8ab8ff;text-decoration:none}a:hover{text-decoration:underline}
h1{font-size:1.5rem;margin:0 0 2px}h2{font-size:1.1rem;margin:26px 0 8px}.dim{color:var(--dim)}
.k{display:flex;gap:10px;flex-wrap:wrap;margin:16px 0 20px}.k div{background:var(--card);border-radius:12px;padding:10px 14px;min-width:120px;flex:1 1 auto}
.k b{display:block;font-size:1.6rem;line-height:1.2}.k span{color:var(--dim);font-size:13px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(350px,100%),1fr));gap:14px}
.card{background:var(--card);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.hd{display:flex;align-items:center;gap:12px}.hd img,.ini{width:46px;height:46px;border-radius:11px;flex:none}
.ini{display:grid;place-items:center;font-weight:700;font-size:1.2rem;background:#252c3c;color:#c9d1e0}
.hd .t{font-weight:650;font-size:1.08rem}.hd .t a{color:var(--fg)}
.chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:2px}.chip{font-size:11.5px;padding:1px 8px;border-radius:99px;border:1px solid}
.rows{display:grid;grid-template-columns:auto 1fr;gap:4px 12px;font-size:13.5px;align-items:baseline}
.rows .c{font-weight:600;white-space:nowrap}.rows .v{color:var(--fg);min-width:0;overflow-wrap:anywhere}.rows .v i{font-style:normal;color:var(--dim)}
.spark{width:100%;height:auto;display:block}.spark .t{font-size:9.5px}
.tg{display:inline-flex;border:1px solid var(--line);border-radius:9px;overflow:hidden;margin-right:14px;vertical-align:middle}
.tg button{background:none;border:0;color:var(--dim);font:inherit;font-size:13px;padding:3px 11px;cursor:pointer}
.tg button+button{border-left:1px solid var(--line)}
body:not([data-m]) .tg [data-m=st],body[data-m=st] .tg [data-m=st],body[data-m=dev] .tg [data-m=dev],body[data-m=dl] .tg [data-m=dl]{background:#252c3c;color:var(--fg)}
body:not([data-m]) .m-dev,body:not([data-m]) .m-dl,body[data-m=st] .m-dev,body[data-m=st] .m-dl,body[data-m=dev] .m-st,body[data-m=dev] .m-dl,body[data-m=dl] .m-st,body[data-m=dl] .m-dev{display:none!important}
body[data-m=dl] .m-stdev{display:none!important}
.ft{display:flex;gap:4px 12px;flex-wrap:wrap;font-size:13px;border-top:1px solid var(--line);padding-top:8px;margin-top:auto}
svg.big{width:100%;height:auto;background:var(--card);border-radius:12px}.t{fill:var(--dim);font-size:11px}.g{stroke:var(--line)}
@media(max-width:600px){body{margin:16px auto;padding:0 10px}.k b{font-size:1.3rem}td:nth-child(4),th:nth-child(4),td:nth-child(6),th:nth-child(6){display:none}}
table{border-collapse:collapse;width:100%;font-size:13px;margin-top:10px}td,th{padding:5px 6px;border-bottom:1px solid var(--line);text-align:left}
.n{text-align:right}.bar{height:8px;border-radius:4px;background:#5bd37a;min-width:2px}.lg span{margin-right:14px;font-size:13px}
.warn{color:#ff8a80}.star{color:#ffd166}
`;

// Fußzeile wie auf allen Seiten von skyvane.app (Impressum seit 02.01.2027).
const FOOT = `<p style="margin-top:3em;font-size:.85rem;opacity:.7"><a href="https://skyvane.app/">SkyVane</a> · ripeat UG (haftungsbeschränkt), Kleinmachnow · <a href="mailto:info@skyvane.app">info@skyvane.app</a> · <a href="https://skyvane.app/impressum/">Impressum / Legal notice</a></p>`;
const page = (title, body) => `<!DOCTYPE html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title><style>${CSS}</style></head><body>${body}${FOOT}</body></html>`;

function icon(a) {
  const src = a.store?.icon || a.testflight?.icon;
  if (src) return `<img src="${esc(src)}" alt="">`;
  const hue = [...a.slug].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);
  return `<div class="ini" style="background:hsl(${hue} 35% 26%)">${esc((a.name || a.slug).slice(0, 1).toUpperCase())}</div>`;
}

// Balken je Tag, gestapelt nach keys; links 0 / Mitte / Höchstwert, unten erster, mittlerer und letzter Tag.
function spark(series, keys, d30) {
  const W = 340, H = 86, L = 24, B = 14, T = 6, d = 30;
  const tot = Array.from({ length: d }, (_, i) => keys.reduce((s, k) => s + (series[k]?.[i] ?? 0), 0));
  const max = Math.max(1, ...tot), bw = (W - L) / d, ph = H - B - T;
  const yv = (v) => H - B - (v / max) * ph;
  const ticks = [...new Set([0, Math.round(max / 2), max])].map((v) =>
    `<line x1="${L}" x2="${W}" y1="${yv(v).toFixed(1)}" y2="${yv(v).toFixed(1)}" class="g"/><text x="${L - 4}" y="${(yv(v) + 3).toFixed(1)}" class="t" text-anchor="end">${v.toLocaleString("de-DE")}</text>`).join("");
  const dl = (i, a) => `<text x="${(L + i * bw + bw / 2).toFixed(1)}" y="${H - 2}" class="t" text-anchor="${a}">${d30[i].slice(8)}.${d30[i].slice(5, 7)}.</text>`;
  let out = "";
  for (let i = 0; i < d; i++) {
    let y = H - B;
    for (const k of keys) {
      const v = series[k]?.[i] ?? 0;
      if (!v) continue;
      const h = (v / max) * ph;
      y -= h;
      out += `<rect x="${(L + i * bw + 0.5).toFixed(1)}" y="${y.toFixed(1)}" width="${(bw - 1.5).toFixed(1)}" height="${h.toFixed(1)}" rx="1.5" fill="${COLOR[k]}"><title>${d30[i]}: ${v}</title></rect>`;
    }
  }
  return `<svg class="spark" viewBox="0 0 ${W} ${H}">${ticks}${out}${dl(0, "start")}${dl(14, "middle")}${dl(29, "end")}</svg>`;
}

// ---------- Cockpit ----------

async function overview(env, apps, key) {
  const now = Date.now(), d30 = days(30), idx = Object.fromEntries(d30.map((d, i) => [d, i]));
  const ev = (await env.DB.prepare(
    `SELECT app, COALESCE(channel, '') AS ch, strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS d,
            SUM(kind = 'start') AS st, SUM(kind = 'download') AS dl,
            COUNT(DISTINCT CASE WHEN kind = 'start' THEN uid END) AS uq
       FROM events WHERE ts > ? GROUP BY app, ch, d`).bind(now - 30 * DAY).all()).results;
  const agg = (await env.DB.prepare(
    `SELECT app, COALESCE(channel, '') AS ch, SUM(kind = 'download') AS dl, SUM(kind = 'start') AS st,
            SUM(kind = 'start' AND ts > ?) AS st7, COUNT(DISTINCT CASE WHEN kind = 'start' AND ts > ? THEN uid END) AS uq7,
            COUNT(DISTINCT uid) AS uq, MAX(CASE WHEN kind = 'start' THEN ts END) AS last
       FROM events GROUP BY app, ch`).bind(now - 7 * DAY, now - 7 * DAY).all()).results;
  let asd = [];
  try {
    asd = (await env.DB.prepare("SELECT app, d, metric, n FROM asc_daily WHERE d >= ?").bind(d30[0]).all()).results;
  } catch (_) { /* noch keine Verkaufsdaten */ }

  const per = {}; // ping-app → {series:{ch:[30]}, tot:{ch:{…}}}
  const slot = (app) => (per[app] ??= { series: {}, dev: {}, tot: {}, asdl: 0 });
  for (const r of ev) {
    const s = slot(r.app), c = chOf(r.app, r.ch), i = idx[r.d];
    if (i == null) continue;
    (s.series[c] ??= Array(30).fill(0))[i] += r.st;
    if (r.uq) (s.dev[c] ??= Array(30).fill(0))[i] += r.uq;
    (s.series.dl ??= Array(30).fill(0))[i] += r.dl;
  }
  for (const r of agg) {
    const s = slot(r.app), c = chOf(r.app, r.ch), t = (s.tot[c] ??= { st: 0, st7: 0, uq: 0, uq7: 0, last: 0, dl: 0 });
    t.st += r.st; t.st7 += r.st7; t.uq += r.uq; t.uq7 += r.uq7; t.dl += r.dl; t.last = Math.max(t.last, r.last || 0);
  }
  for (const r of asd) {
    const s = slot(r.app), i = idx[r.d];
    if (r.metric === "downloads") { s.asdl += r.n; if (i != null) (s.series.asdl ??= Array(30).fill(0))[i] += r.n; }
  }

  const K = { st7: 0, uq7: 0, tf: 0, dl: 0, asdl: 0, live: 0 };
  const empty = { series: {}, dev: {}, tot: {}, asdl: 0 };
  const cards = apps.map((a) => {
    const io = per[a.ios?.ping] || empty, an = per[a.android?.ping] || empty;
    const t = (p, c) => p.tot[c] || {};
    const sum = (f) => [t(io, "appstore"), t(io, "testflight"), t(an, "android")].reduce((s, x) => s + (x[f] || 0), 0);
    K.st7 += sum("st7"); K.uq7 += sum("uq7"); K.tf += a.testflight?.sessions30 || 0; K.dl += t(an, "android").dl || 0;
    K.asdl += io.asdl; if (a.store) K.live++;
    const series = { appstore: io.series.appstore, testflight: io.series.testflight, android: an.series.android };
    const keys = ["appstore", "testflight", "android"].filter((k) => series[k]);
    const devs = { appstore: io.dev.appstore, testflight: io.dev.testflight, android: an.dev.android };
    const dkeys = ["appstore", "testflight", "android"].filter((k) => devs[k]);
    const dls = { asdl: io.series.asdl, dl: an.series.dl?.some((v) => v) ? an.series.dl : undefined };
    const lkeys = ["asdl", "dl"].filter((k) => dls[k]);
    const pingLine = (x) => (x.st ? ` · ${n(x.st7)} Starts / ${n(x.uq7)} Geräte <i>(7 T)</i>` : "");

    const chips = [], rows = [];
    if (a.store) {
      const s = a.store;
      chips.push(`<span class="chip" style="color:${COLOR.appstore}">App Store ${esc(s.version)}</span>`);
      rows.push(`<span class="c" style="color:${COLOR.appstore}">App Store</span><span class="v">${esc(s.version)} <i>· ${dmy(s.date)}</i>`
        + (s.ratings ? ` · <span class="star">★</span> ${Number(s.rating).toFixed(1).replace(".", ",")} <i>(${n(s.ratings)})</i>` : " · <i>keine Bewertung</i>")
        + (io.asdl ? ` · ${n(io.asdl)} Downloads <i>(30 T)</i>` : "") + pingLine(t(io, "appstore")) + "</span>");
    }
    if (a.testflight?.build) {
      const f = a.testflight;
      chips.push(`<span class="chip" style="color:${COLOR.testflight}">TestFlight ${esc(f.version)} (${esc(f.build)})</span>`);
      rows.push(`<span class="c" style="color:${COLOR.testflight}">TestFlight</span><span class="v">${esc(f.version)} (${esc(f.build)}) <i>· ${dmy(f.uploaded)}</i>`
        + (f.expired ? ` <span class="warn">abgelaufen</span>` : "")
        + ` · ${n(f.testers)} Tester · ${n(f.sessions30)} Sitzungen` + (f.crashes30 ? ` · <span class="warn">${n(f.crashes30)} Abstürze</span>` : "")
        + (f.feedback30 ? ` · ${n(f.feedback30)} Feedback` : "") + ` <i>(30 T)</i>` + pingLine(t(io, "testflight")) + "</span>");
    }
    if (a.android) {
      const l = a.android.latest, x = t(an, "android");
      const v = l ? `${l.versionName} (${l.versionCode})` : "";
      chips.push(`<span class="chip" style="color:${COLOR.android}">Android ${esc(v || "Test")}</span>`);
      rows.push(`<span class="c" style="color:${COLOR.android}">Android</span><span class="v">${esc(v || "–")}`
        + ` · ${n(x.dl || 0)} Downloads · ${n(x.st || 0)} Starts / ${n(x.uq || 0)} Geräte` + (x.st7 ? ` <i>· 7 T: ${n(x.st7)} / ${n(x.uq7)}</i>` : "")
        + (x.last ? ` <i>· zuletzt ${ago(x.last, now)}</i>` : "") + "</span>");
    }
    const links = [
      `<a href="/s/${key}?app=${encodeURIComponent(a.slug)}">Einzelheiten</a>`,
      link(a.store?.url, "App Store"),
      a.ios?.asc ? link(`https://appstoreconnect.apple.com/apps/${a.ios.asc}/testflight/ios`, "TestFlight") : "",
      link(a.android?.page, "Android-Download"),
      link(a.repo && `https://github.com/${a.repo}`, "Repo"),
      link(a.android?.repo && `https://github.com/${a.android.repo}`, "Repo Android"),
      link(a.help, "Hilfe"), link(a.privacy, "Datenschutz"),
    ].filter(Boolean).join("");
    const none = (t) => `<div class="dim" style="font-size:12.5px">${t}</div>`;
    const sp = `<div class="m-st">${keys.length ? spark(series, keys, d30) : none(`Noch keine Startmeldungen${a.ios ? " — kommen mit der nächsten iOS-Fassung" : ""}.`)}</div>`
      + `<div class="m-dev">${dkeys.length ? spark(devs, dkeys, d30) : none("Keine Geräte in den letzten 30 Tagen.")}</div>`
      + `<div class="m-dl">${lkeys.length ? spark(dls, lkeys, d30) : none("Keine Downloads in den letzten 30 Tagen.")}</div>`;
    return `<div class="card"><div class="hd">${icon(a)}<div><div class="t"><a href="/s/${key}?app=${encodeURIComponent(a.slug)}">${esc(a.name)}</a></div>
<div class="chips">${chips.join("")}</div></div></div><div class="rows">${rows.join("")}</div>${sp}<div class="ft">${links}</div></div>`;
  }).join("");

  const chLegend = ["appstore", "testflight", "android"].map((k) => `<span style="color:${COLOR[k]}">■ ${CH[k]}</span>`).join("");
  const legend = `<span class="tg"><button data-m="dl">Downloads</button><button data-m="dev">Geräte</button><button data-m="st">Starts</button></span>`
    + `<span class="m-stdev">${chLegend}</span><span class="m-dl"><span style="color:${COLOR.asdl}">■ App Store</span><span style="color:${COLOR.dl}">■ Android</span></span>`;
  return page("SkyVane Cockpit", `<h1>SkyVane Cockpit</h1>
<div class="dim">Stand ${when(now)} · App-Store-/TestFlight-Daten ${apps.collectedAt ? when(apps.collectedAt) : "noch nicht gesammelt"} · Balken je Tag, 30 Tage: <span class="m-st">Starts</span><span class="m-dev">Geräte (verschiedene Kennungen)</span><span class="m-dl">Downloads</span></div>
<div class="k"><div><b>${n(apps.length)}</b><span>Apps, ${n(K.live)} im Store</span></div><div><b>${n(K.st7)}</b><span>Starts (7 T)</span></div>
<div><b>${n(K.uq7)}</b><span>Geräte (7 T)</span></div><div><b>${n(K.tf)}</b><span>TestFlight-Sitzungen (30 T)</span></div>
${K.asdl ? `<div><b>${n(K.asdl)}</b><span>App-Store-Downloads (30 T)</span></div>` : ""}<div><b>${n(K.dl)}</b><span>Android-Downloads</span></div></div>
<div class="lg">${legend}</div><div class="grid" style="margin-top:8px">${cards}</div>
<p class="dim" style="font-size:12.5px;margin-top:22px">Starts und Geräte zählen die Apps selbst (zufällige Kennung je Installation, abschaltbar);
TestFlight-Sitzungen, Tester, Abstürze und App-Store-Downloads kommen aus App Store Connect, Bewertungen aus dem deutschen Store.</p>
<script>
// Umschalter Downloads / Geräte / Starts für alle Balken, gemerkt im Browser.
(function () {
  var b = document.body, m = "st";
  try { m = localStorage.getItem("cockpit-m") || "st"; } catch (e) {}
  b.setAttribute("data-m", m);
  document.querySelectorAll(".tg button").forEach(function (x) {
    x.addEventListener("click", function () { b.setAttribute("data-m", x.dataset.m); try { localStorage.setItem("cockpit-m", x.dataset.m); } catch (e) {} });
  });
})();
</script>`);
}

// ---------- Einzelheiten ----------

async function detail(env, apps, q, key) {
  const a = apps.find((x) => x.slug === q || pings(x).includes(q)) || { slug: q, name: q, android: { ping: q } };
  const ids = pings(a), now = Date.now(), d90 = days(90), idx = Object.fromEntries(d90.map((d, i) => [d, i]));
  const ph = ids.map(() => "?").join(",");
  const ev = (await env.DB.prepare(
    `SELECT app, COALESCE(channel, '') AS ch, strftime('%Y-%m-%d', ts / 1000, 'unixepoch') AS d,
            SUM(kind = 'start') AS st, SUM(kind = 'download') AS dl
       FROM events WHERE app IN (${ph}) AND ts > ? GROUP BY app, ch, d`).bind(...ids, now - 90 * DAY).all()).results;
  const dev = (await env.DB.prepare(
    `SELECT app, uid, COALESCE(channel, '') AS ch, COUNT(*) AS n, MIN(ts) AS first, MAX(ts) AS last,
            (SELECT version FROM events e2 WHERE e2.uid = e.uid AND e2.app = e.app AND e2.kind = 'start' ORDER BY ts DESC LIMIT 1) AS v
       FROM events e WHERE app IN (${ph}) AND kind = 'start' GROUP BY app, uid ORDER BY last DESC LIMIT 500`).bind(...ids).all()).results;
  let asd = [];
  try {
    asd = (await env.DB.prepare(`SELECT d, n FROM asc_daily WHERE app = ? AND metric = 'downloads' AND d >= ?`).bind(a.ios?.ping ?? "", d90[0]).all()).results;
  } catch (_) {}

  const S = {};
  const put = (k, i, v) => { (S[k] ??= Array(90).fill(0))[i] += v; };
  for (const r of ev) {
    const i = idx[r.d];
    if (i == null) continue;
    if (r.st) put(chOf(r.app, r.ch), i, r.st);
    if (r.dl) put("dl", i, r.dl);
  }
  for (const r of asd) if (idx[r.d] != null && r.n) put("asdl", idx[r.d], r.n);
  const keys = ["appstore", "testflight", "android", "debug", "dl", "asdl"].filter((k) => S[k]);
  const NAME = { appstore: "Starts App Store", testflight: "Starts TestFlight", android: "Starts Android", debug: "Starts Entwicklung", dl: "Android-Downloads", asdl: "App-Store-Downloads" };

  // Linien vom ersten Tag mit Daten bis heute, höchstens 90 Tage
  const firsts = keys.map((k) => S[k].findIndex((v) => v > 0)).filter((i) => i >= 0);
  const first = Math.min(firsts.length ? Math.min(...firsts) : 89, 83);
  const span = d90.slice(first), W = 860, H = 240, P = 34;
  const max = Math.max(1, ...keys.flatMap((k) => S[k].slice(first)));
  const x = (i) => P + (span.length < 2 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (span.length - 1));
  const y = (v) => H - P - (v * (H - 2 * P)) / max;
  const ticks = [0, Math.round(max / 2), max].map((v) => `<text x="4" y="${y(v) + 4}" class="t">${v}</text><line x1="${P}" x2="${W - P}" y1="${y(v)}" y2="${y(v)}" class="g"/>`).join("");
  const step = Math.ceil(span.length / 7);
  const labels = span.map((d, i) => (i === 0 || i === span.length - 1 || i % step === 0) ? `<text x="${x(i)}" y="${H - 8}" class="t" text-anchor="middle">${d.slice(8)}.${d.slice(5, 7)}.</text>` : "").join("");
  const lines = keys.map((k) => {
    const v = S[k].slice(first);
    const path = v.map((val, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(val).toFixed(1)}`).join(" ");
    const dots = v.map((val, i) => val ? `<circle cx="${x(i).toFixed(1)}" cy="${y(val).toFixed(1)}" r="3" fill="${COLOR[k]}"><title>${span[i]} ${NAME[k]}: ${val}</title></circle>` : "").join("");
    return `<path d="${path}" fill="none" stroke="${COLOR[k]}" stroke-width="2"${k === "dl" || k === "asdl" ? ' stroke-dasharray="5 3"' : ""}/>${dots}`;
  }).join("");
  const chart = keys.length ? `<div class="lg">${keys.map((k) => `<span style="color:${COLOR[k]}">● ${NAME[k]}</span>`).join("")}</div>
<svg class="big" viewBox="0 0 ${W} ${H}">${ticks}${labels}${lines}</svg>` : `<p class="dim">Noch keine Meldungen der App — kommen mit der nächsten Fassung.</p>`;

  const tot = (k) => (S[k] || []).reduce((s, v) => s + v, 0);
  const kpis = keys.filter((k) => k !== "debug").map((k) => `<div><b style="color:${COLOR[k]}">${n(tot(k))}</b><span>${NAME[k]}</span></div>`).join("");
  const f = a.testflight, s = a.store, l = a.android?.latest;
  const facts = [
    s && `<div><b style="color:${COLOR.appstore}">${esc(s.version)}</b><span>App Store seit ${dmy(s.date)}${s.ratings ? ` · ★ ${Number(s.rating).toFixed(1).replace(".", ",")} (${n(s.ratings)})` : ""}</span></div>`,
    f?.build && `<div><b style="color:${COLOR.testflight}">${esc(f.version)} (${esc(f.build)})</b><span>TestFlight ${dmy(f.uploaded)} · ${n(f.testers)} Tester · ${n(f.installs)} Inst.</span></div>`,
    f?.build && `<div><b>${n(f.sessions30)}</b><span>TF-Sitzungen (30 T)${f.crashes30 ? ` · <span class="warn">${n(f.crashes30)} Abstürze</span>` : ""}</span></div>`,
    l && `<div><b style="color:${COLOR.android}">${esc(l.versionName)} (${esc(l.versionCode)})</b><span>Android-Test-APK</span></div>`,
  ].filter(Boolean).join("");

  const latest = { appstore: s?.version, testflight: f && `${f.version} (${f.build})`, android: l && `${l.versionName} (${l.versionCode})` };
  const maxN = Math.max(1, ...dev.map((r) => r.n));
  const rows = dev.map((r) => {
    const c = chOf(r.app, r.ch), v = r.v || "";
    const cur = latest[c] && (v === latest[c] || (c === "appstore" && v.startsWith(latest[c] + " ")));
    return `<tr><td><code>${esc(r.uid.slice(0, 8))}</code></td><td style="color:${COLOR[c]}">${CH[c] || esc(c)}</td><td class="n">${r.n}</td>
      <td><div class="bar" style="width:${((r.n / maxN) * 100).toFixed(1)}%;background:${COLOR[c]}"></div></td><td>${esc(v)}${cur ? " ✓" : ""}</td>
      <td>${when(r.first)}</td><td>${when(r.last)} <span class="dim">${ago(r.last, now)}</span></td></tr>`;
  }).join("");
  const links = [
    `<a href="/s/${key}">← Cockpit</a>`, link(s?.url, "App Store"),
    a.ios?.asc ? link(`https://appstoreconnect.apple.com/apps/${a.ios.asc}/testflight/ios`, "TestFlight") : "",
    link(a.android?.page, "Android-Download"), link(a.repo && `https://github.com/${a.repo}`, "Repo"),
    link(a.android?.repo && `https://github.com/${a.android.repo}`, "Repo Android"), link(a.help, "Hilfe"), link(a.privacy, "Datenschutz"),
  ].filter(Boolean).join(" · ");

  return page(`${a.name} · SkyVane`, `<div class="hd">${icon(a)}<div><h1>${esc(a.name)}</h1><div class="dim">${links}</div></div></div>
<div class="dim" style="margin-top:10px">Stand ${when(now)} · bis 90 Tage</div>
<div class="k">${facts}${kpis}</div>${chart}
<h2>Geräte (${n(dev.length)})</h2>${dev.length ? `<table><tr><th>Kennung</th><th>Kanal</th><th class="n">Starts</th><th style="width:22%"></th><th>Fassung</th><th>erster</th><th>letzter</th></tr>${rows}</table>` : `<p class="dim">Noch keine.</p>`}`);
}
