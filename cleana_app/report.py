"""Gesundheitsbericht als PDF (über Chrome/Chromium ohne Fenster) oder HTML."""
import html
import os
import shutil
import subprocess
import time

from . import network, security, sysinfo, tips
from .util import DATA_DIR, run


def _h(n):
    if n is None:
        return "–"
    for u in ("B", "KB", "MB", "GB", "TB"):
        if abs(n) < 1024:
            return f"{n:.1f} {u}".replace(".", ",")
        n /= 1024
    return f"{n:.1f} PB"


def _docs_dir():
    rc, out, _ = run(["xdg-user-dir", "DOCUMENTS"], timeout=3)
    d = out.strip() or os.path.expanduser("~/Dokumente")
    os.makedirs(d, exist_ok=True)
    return d


def build_html(sampler, insights, history):
    e = html.escape
    s = sampler.snapshot()
    st = sysinfo.static_info()
    d = sysinfo.disks()
    ins = insights.get()
    h = sysinfo.health(s, d, {"failed": len(ins.get("failed", [])), "updates": ins.get("updates", 0), "reboot": ins.get("reboot")})
    t = tips.tips(s, d, ins, network.speed_history())
    sec = security.check()
    sens = sysinfo.all_sensors()
    speed = network.speed_history()[-10:]
    try:
        day = history.query("24h")["summary"]
        week = history.query("7d")["summary"]
    except Exception:
        day = week = {}

    def row(*cells):
        return "<tr>" + "".join(f"<td>{c}</td>" for c in cells) + "</tr>"

    def stat_line(sm, k, unit, fmt="{:.0f}"):
        x = sm.get(k) or {}
        if x.get("avg") is None:
            return "–"
        return f"Ø {fmt.format(x['avg'])} {unit} · max {fmt.format(x['max'])} {unit}"

    col = {"ok": "#059669", "info": "#2563eb", "warn": "#d97706", "crit": "#dc2626", "good": "#059669"}
    parts = [f"""<!doctype html><html lang="de"><head><meta charset="utf-8"><title>Cleana-Bericht</title><style>
    @page {{ size: A4; margin: 16mm 14mm; }}
    body {{ font-family: Inter, 'Noto Sans', sans-serif; color: #1e2140; font-size: 10.5pt; line-height: 1.45; }}
    h1 {{ font-size: 22pt; margin: 0; color: #6d28d9; }}
    h2 {{ font-size: 13pt; margin: 22px 0 8px; color: #4c1d95; border-bottom: 2px solid #ede9fe; padding-bottom: 4px; }}
    .head {{ display: flex; justify-content: space-between; align-items: center; }}
    .score {{ font-size: 34pt; font-weight: 800; color: #0891b2; text-align: right; line-height: 1; }}
    .score small {{ display: block; font-size: 10pt; color: #6b7280; font-weight: 500; }}
    table {{ width: 100%; border-collapse: collapse; margin: 4px 0; }}
    td {{ padding: 5px 8px; border-bottom: 1px solid #eef0f6; vertical-align: top; }}
    td:first-child {{ color: #6b7280; width: 32%; }}
    .pill {{ display: inline-block; padding: 1px 8px; border-radius: 10px; color: #fff; font-size: 8.5pt; font-weight: 700; }}
    .bar {{ height: 7px; background: #eef0f6; border-radius: 5px; overflow: hidden; }} .bar i {{ display: block; height: 100%; background: linear-gradient(90deg,#7c3aed,#22d3ee); }}
    .muted {{ color: #6b7280; font-size: 9pt; }}
    </style></head><body>
    <div class="head"><div><h1>Cleana – Gesundheitsbericht</h1><div class="muted">{e(st['hostname'])} · erstellt am {time.strftime('%d.%m.%Y um %H:%M Uhr')}</div></div>
    <div class="score">{h['score']}<small>von 100 · {e(h['label'])}</small></div></div>
    <h2>Bewertung</h2><table>"""]
    parts += [row(f"−{r['points']} Punkte", e(r["why"])) for r in h["reasons"]] or [row("Keine Abzüge", "Alles im grünen Bereich.")]
    parts.append("</table><h2>System</h2><table>")
    for k, v in [("Betriebssystem", st["os"]), ("Kernel", st["kernel"]), ("Prozessor", f"{st['cpu']} ({st['cores']} Kerne / {st['threads']} Threads)"),
                 ("Arbeitsspeicher", _h(st["memTotal"])), ("Grafik", ", ".join(st["gpus"])), ("Mainboard", st["board"]), ("BIOS", st["bios"]),
                 ("Laufzeit", f"{s.get('uptime', 0) / 3600:.1f} Stunden")]:
        parts.append(row(e(k), e(str(v or "–"))))
    parts.append("</table><h2>Auslastung (letzte 24 Stunden / 7 Tage)</h2><table>")
    for lbl, k, u in [("Prozessor", "cpu", "%"), ("Arbeitsspeicher", "mem", "%"), ("CPU-Temperatur", "cpuTemp", "°C"),
                      ("Grafikkarte", "gpuUtil", "%"), ("GPU-Temperatur", "gpuTemp", "°C")]:
        parts.append(row(lbl, f"{stat_line(day, k, u)}<br><span class='muted'>7 Tage: {stat_line(week, k, u)}</span>"))
    if day:
        parts.append(row("Datenverkehr 24 h", f"↓ {_h(day.get('rxTotal'))} · ↑ {_h(day.get('txTotal'))}"))
    parts.append("</table><h2>Laufwerke</h2><table>")
    for p in d["partitions"]:
        parts.append(row(e(p["mount"]), f"{_h(p['used'])} von {_h(p['total'])} ({p['percent']:.0f} %)<div class='bar'><i style='width:{p['percent']}%'></i></div>"))
    for x in d["physical"]:
        sm = x.get("smart")
        stxt = "nicht geprüft" if not sm else ("OK" if sm.get("passed") else "WARNUNG")
        extra = ""
        if sm:
            extra = " · ".join(v for v in [f"{sm['hours']} Std." if sm.get("hours") is not None else "",
                                            f"Abnutzung {sm['wear']} %" if sm.get("wear") is not None else ""] if v)
        parts.append(row(e(f"{x['model'] or x['name']} ({x['kind']})"), f"{_h(x['size'])} · SMART: {stxt} {e(extra)}"))
    parts.append("</table><h2>Temperaturen & Lüfter</h2><table>")
    for z in sens:
        val = f"{z['current']:.0f} °C" if z["kind"] == "temp" else f"{z['current']:.0f} U/min"
        parts.append(row(e(f"{z['label']} ({z['chip']})"), val))
    parts.append(f"</table><h2>Sicherheit ({sec['score']} / 100)</h2><table>")
    for it in sec["items"]:
        parts.append(row(e(it["title"]), f"<span class='pill' style='background:{col[it['status']]}'>{ {'ok': 'OK', 'info': 'Info', 'warn': 'Warnung', 'crit': 'Kritisch'}[it['status']]}</span> {e(it['detail'])}"))
    parts.append("</table><h2>Internet</h2><table>")
    if speed:
        for x in reversed(speed):
            parts.append(row(time.strftime("%d.%m.%Y %H:%M", time.localtime(x["t"])), f"↓ {x['download']:.1f} Mbit/s · ↑ {x['upload']:.1f} Mbit/s · Ping {x['latency']:.0f} ms"))
    else:
        parts.append(row("Speedtest", "Noch keine Messung."))
    parts.append("</table><h2>Tipps</h2><table>")
    for x in t:
        parts.append(row(f"<span class='pill' style='background:{col[x['level']]}'>{ {'crit': 'Kritisch', 'warn': 'Warnung', 'info': 'Hinweis', 'good': 'Gut'}[x['level']]}</span>",
                         f"<b>{e(x['title'])}</b><br><span class='muted'>{e(x['text'])}</span>"))
    parts.append(f"</table><p class='muted' style='margin-top:24px'>Erstellt mit Cleana. Werte sind Momentaufnahmen bzw. Mittelwerte aus dem Verlauf von Cleana.</p></body></html>")
    return "".join(parts)


def create(job, sampler, insights, history):
    job.line("Sammle Daten …")
    for _ in range(40):   # Hintergrundprüfungen abwarten (direkt nach dem Start noch leer)
        if insights.get().get("checked"):
            break
        time.sleep(1)
    doc = build_html(sampler, insights, history)
    job.progress = 0.5
    stamp = time.strftime("%Y-%m-%d_%H-%M")
    tmp_html = DATA_DIR / "bericht.html"
    tmp_html.write_text(doc, encoding="utf-8")
    out_dir = _docs_dir()
    pdf = os.path.join(out_dir, f"Cleana-Bericht_{stamp}.pdf")
    browser = next((b for b in ("google-chrome", "chromium", "chromium-browser", "brave-browser", "microsoft-edge") if shutil.which(b)), None)
    if browser:
        job.line("Erzeuge PDF …")
        prof = DATA_DIR / "pdf-profile"
        r = subprocess.run([browser, "--headless=new", "--disable-gpu", "--no-first-run", f"--user-data-dir={prof}",
                            "--no-pdf-header-footer", f"--print-to-pdf={pdf}", tmp_html.as_uri()],
                           capture_output=True, text=True, timeout=120)
        if os.path.exists(pdf) and os.path.getsize(pdf) > 1000:
            job.line(f"Gespeichert: {pdf}")
            subprocess.Popen(["xdg-open", pdf], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            job.result = {"path": pdf}
            return job.result
        job.line("PDF-Erstellung fehlgeschlagen – speichere als HTML.")
    out = os.path.join(out_dir, f"Cleana-Bericht_{stamp}.html")
    with open(out, "w", encoding="utf-8") as f:
        f.write(doc)
    subprocess.Popen(["xdg-open", out], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    job.line(f"Gespeichert: {out}")
    job.result = {"path": out}
    return job.result
