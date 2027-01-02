#!/usr/bin/env python3
"""Seiten einer App auf SkyVane umschreiben: Mail, Adressen, Fußzeile. Mehrfach aufrufbar (idempotent).
Aufruf: umschreiben.py <ordner> [...]"""
import re, sys, pathlib

FOOT = ('<p class="skyvane" style="margin-top:3em;font-size:.85rem;opacity:.7">'
        '<a href="https://skyvane.app/">SkyVane</a> · ripeat UG (haftungsbeschränkt), Kleinmachnow · '
        '<a href="mailto:info@skyvane.app">info@skyvane.app</a> · '
        '<a href="https://skyvane.app/impressum/">Impressum / Legal notice</a></p>')
# Anbieterin seit 02.01.2027: die UG statt „Privatperson“ (Nutzer).
OWNER = [(" (Privatperson, Deutschland)", " · ripeat UG (haftungsbeschränkt), Kleinmachnow"),
         (" (private individual, Germany)", " · ripeat UG (haftungsbeschränkt), Kleinmachnow, Germany")]

def rewrite(p: pathlib.Path):
    s = p.read_text(encoding="utf-8")
    t = s.replace("deepframe.support@gmail.com", "info@skyvane.app")
    t = re.sub(r"https?://deepskyplan\.github\.io/", "https://skyvane.app/", t)
    # Kein ©-Vermerk mehr (Nutzer, 02.01.2027: in DE/EU ohne Rechtswirkung).
    t = re.sub(r'\n?<p class="(dim|meta)">© (20\d\d )?AK</p>', "", t)
    t = re.sub(r'<p class="(dim|meta)">© (20\d\d )?AK ·\s*', r'<p class="\1">', t)
    t = re.sub(r' · © (20\d\d )?AK(?= ·|</|\s*\n)', "", t)
    t = re.sub(r'© (20\d\d )?AK · ', "", t)
    for a, b in OWNER:
        t = re.sub(re.escape(a).replace(r"\ ", r"\s+"), b, t)
    # Verantwortlicher (DSGVO) und Anschriftblöcke: die UG mit voller Anschrift statt App-Name.
    ug = r"[A-Z][\w ]*?\s·\sripeat UG \(haftungsbeschränkt\), Kleinmachnow(, Germany)?"
    t = re.sub(r"(Verantwortlich|Controller): " + ug, r"\1: ripeat UG (haftungsbeschränkt), Blachfeld 32, 14532 Kleinmachnow\2", t)
    t = re.sub(r"(<address>\s*)" + ug + r"<br>", r"\1ripeat UG (haftungsbeschränkt)<br>\nBlachfeld 32, 14532 Kleinmachnow\2<br>", t)
    if 'class="skyvane"' in t:
        t = re.sub(r'<p class="skyvane"[^>]*>.*?</p>', FOOT, t, count=1, flags=re.S)
    elif "</body>" in t:
        t = t.replace("</body>", FOOT + "\n</body>", 1)
    if t != s:
        p.write_text(t, encoding="utf-8")
        print("  umgeschrieben:", p)

for d in sys.argv[1:]:
    for p in pathlib.Path(d).rglob("*.html"):
        rewrite(p)
