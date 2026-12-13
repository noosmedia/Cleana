"""Lokaler HTTP-Server (nur 127.0.0.1) für die Oberfläche."""
import json
import mimetypes
import os
import secrets
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import __version__, boot, cleaner, files, guardian, history, installs, jobs, netproc, network, repair, report, security, settings, sysinfo, tips
from .util import APP_DIR, IS_MAC, IS_WIN, PLATFORM, run_root

WEB_DIR = APP_DIR.parent / "web"
# Unter Windows kommen Dateitypen sonst aus der Registry (dort ist .js manchmal text/plain)
for _ext, _typ in ((".js", "application/javascript"), (".css", "text/css"), (".svg", "image/svg+xml"),
                   (".html", "text/html"), (".png", "image/png")):
    mimetypes.add_type(_typ, _ext)
ASSETS_DIR = APP_DIR.parent / "assets"
TOKEN = secrets.token_urlsafe(24)

sampler = None
insights = None
hist = None
guard = None
netp = None
_last = {}  # letzte Ergebnisse langer Scans
_cache = {}
_cache_lock = threading.Lock()


def cached(key, ttl, fn):
    with _cache_lock:
        v = _cache.get(key)
        if v and time.time() - v[0] < ttl:
            return v[1]
    val = fn()
    with _cache_lock:
        _cache[key] = (time.time(), val)
    return val


def invalidate(*keys):
    with _cache_lock:
        for k in keys:
            _cache.pop(k, None)


# ---------------------------------------------------------------- Aufgaben

def smart_job(job):
    d = sysinfo.disks()
    devs = ["/dev/" + p["name"] for p in d["physical"]]
    job.line("Lese SMART-Daten aller Laufwerke – Admin-Passwort nötig …")
    raw = {}

    def on_line(line):
        if line.startswith("@@SMART@@"):
            raw.update(json.loads(line[9:]))
        else:
            job.line(line)

    rc = run_root([{"a": "smart", "devs": devs, "title": "SMART auslesen"}], on_line=on_line)
    res = sysinfo.smart_cache()
    for dev, data in raw.items():
        parsed = sysinfo.parse_smart(dev, data)
        if parsed:
            res[dev.replace("/dev/", "")] = parsed
            state = "OK" if parsed.get("passed") else ("WARNUNG" if parsed.get("passed") is False else "unbekannt")
            job.line(f"{dev}: {state}")
    sysinfo.store_smart(res)
    invalidate("disks")
    if rc != 0 and not raw:
        job.status = "error"
    return res


def clean_job(job, selection):
    scan = _cache.get("cleanscan", (0, None))[1] or cleaner.scan()
    res = cleaner.clean(job, selection, scan)
    invalidate("cleanscan")
    insights.refresh()
    return res


def repair_job(job, rid):
    r = repair.run_repair(job, rid)
    invalidate("repairs")
    insights.refresh()
    return r


def uninstall_job(job, body):
    r = installs.remove_everything(job, body.get("label", "deinstallation"), body.get("packages", []),
                                   body.get("flatpaks", []), body.get("paths", []), body.get("backup", True))
    invalidate("programs", "packages", "leftovers")
    insights.refresh()
    return r


def scan_clean_job(job):
    job.line("Durchsuche Caches, Papierkorb, Protokolle und Paketreste …")
    res = cleaner.scan()
    with _cache_lock:
        _cache["cleanscan"] = (time.time(), res)
    job.result = res
    return res


# ---------------------------------------------------------------- Routen

def api_get(path, q):
    if path == "/api/live":
        return sampler.snapshot(history=q.get("history") == "1")
    if path == "/api/overview":
        s = sampler.snapshot()
        d = cached("disks", 30, sysinfo.disks)
        ins = insights.get()
        h = sysinfo.health(s, d, {"failed": len(ins.get("failed", [])), "updates": ins.get("updates", 0),
                                  "reboot": ins.get("reboot")})
        t = tips.tips(s, d, ins, network.speed_history())
        return {"health": h, "tips": t, "insights": ins, "static": sysinfo.static_info(),
                "disks": d, "battery": sysinfo.battery(), "traffic": sampler.traffic(),
                "speed": (network.speed_history() or [None])[-1], "version": __version__,
                "platform": PLATFORM, "pending": not ins.get("checked")}
    if path == "/api/system":
        return {"static": sysinfo.static_info(), "sensors": sysinfo.all_sensors(), "battery": sysinfo.battery(),
                "gpu": sysinfo.gpu_live()}
    if path == "/api/processes":
        return sysinfo.processes()
    if path == "/api/disks":
        return cached("disks", 10, sysinfo.disks)
    if path == "/api/network":
        return cached("network", 3, network.overview)
    if path == "/api/connections":
        return network.connections()
    if path == "/api/neighbors":
        return cached("neighbors", 20, network.neighbors)
    if path == "/api/publicip":
        return network.public_info(force=q.get("force") == "1")
    if path == "/api/netdiag":
        return network.diagnose()
    if path == "/api/speedhistory":
        return network.speed_history()
    if path == "/api/traffic":
        return sampler.traffic()
    if path == "/api/cleanscan":
        v = _cache.get("cleanscan")
        return v[1] if v else None
    if path == "/api/repairs":
        return cached("repairs", 120, repair.diagnose)
    if path == "/api/programs":
        return cached("programs", 120, installs.programs)
    if path == "/api/packages":
        return cached("packages", 120, installs.packages_all)
    if path == "/api/uninstall/preview":
        return installs.uninstall_preview(q.get("key", ""))
    if path == "/api/tracks":
        return installs.tracks()
    if path == "/api/track":
        return installs.track_detail(q.get("id", ""))
    if path == "/api/leftovers":
        return cached("leftovers", 120, installs.leftovers)
    if path == "/api/startup":
        return {"autostart": sysinfo.autostart(), **cached("services", 30, sysinfo.services),
                "ignored": settings.get().get("ignoredServices", [])}
    if path == "/api/updates":
        return cached("updates", 300, sysinfo.updates)
    if path == "/api/logs":
        return sysinfo.logs(int(q.get("prio", 3)), int(q.get("limit", 200)))
    if path == "/api/insights":
        return insights.get()
    if path == "/api/job":
        j = jobs.get(q.get("id", ""))
        return j.to_dict(int(q.get("since", 0))) if j else None
    if path == "/api/history":
        return hist.query(q.get("range", "24h"))
    if path == "/api/history/disks":
        return hist.disks()
    if path == "/api/gpuprocs":
        return sysinfo.gpu_processes()
    if path == "/api/netproc":
        return netp.get()
    if path == "/api/devices":
        return guard.device_list()
    if path == "/api/security":
        return cached("security", 60, security.check)
    if path == "/api/boot":
        return cached("boot", 60, boot.suggestions)
    if path == "/api/settings":
        return settings.get()
    if path == "/api/events":
        return guard.get_events()
    if path == "/api/files/last":
        return _last.get(q.get("kind", ""))
    if path == "/api/thumb":
        return ("FILE", q.get("path", ""))
    if path == "/api/jobs":
        return jobs.running()
    raise KeyError(path)


def api_post(path, b):
    if path == "/api/kill":
        ok, msg = sysinfo.kill_process(b.get("pid"), b.get("force", False))
        return {"ok": ok, "msg": msg}
    if path == "/api/speedtest":
        return {"job": jobs.start("Speedtest", network.speedtest).id}
    if path == "/api/smart":
        return {"job": jobs.start("SMART-Prüfung", smart_job).id}
    if path == "/api/cleanscan":
        return {"job": jobs.start("Bereinigung scannen", scan_clean_job).id}
    if path == "/api/clean":
        return {"job": jobs.start("Bereinigung", clean_job, b.get("items", [])).id}
    if path == "/api/repair":
        return {"job": jobs.start(repair.BY_ID.get(b.get("id"), {}).get("title", "Reparatur"), repair_job, b.get("id")).id}
    if path == "/api/repairs/refresh":
        invalidate("repairs")
        return {"ok": True}
    if path == "/api/uninstall":
        return {"job": jobs.start("Deinstallation", uninstall_job, b).id}
    if path == "/api/track/start":
        return {"job": jobs.start("Installationsüberwachung", installs.track_start, b.get("name", "")).id}
    if path == "/api/track/stop":
        def stop(job, tid):
            r = installs.track_stop(job, tid)
            invalidate("programs")
            return r
        return {"job": jobs.start("Aufzeichnung auswerten", stop, b.get("id", "")).id}
    if path == "/api/track/delete":
        return {"ok": installs.track_delete(b.get("id", ""))}
    if path == "/api/track/rename":
        installs.track_rename(b.get("id", ""), b.get("name", ""))
        return {"ok": True}
    if path == "/api/install":
        def inst(job, kind, target, name):
            r = installs.install_and_track(job, kind, target, name)
            invalidate("programs", "packages")
            return r
        return {"job": jobs.start("Installieren & überwachen", inst, b.get("kind"), b.get("target", ""),
                                  b.get("name", "")).id}
    if path == "/api/purgerc":
        def purge(job):
            pk = installs.leftovers()["residualPackages"]
            if not pk:
                job.line("Keine Paket-Reste vorhanden.")
                return {"ok": True}
            rc = run_root([{"a": "purge_rc", "pkgs": pk, "title": f"{len(pk)} Paket-Reste entfernen"}], on_line=job.line)
            invalidate("leftovers", "cleanscan")
            insights.refresh()
            return {"ok": rc == 0}
        return {"job": jobs.start("Paket-Reste entfernen", purge).id}
    if path == "/api/autostart":
        ok, msg = sysinfo.set_autostart(b.get("file", ""), bool(b.get("enabled")))
        return {"ok": ok, "msg": msg}
    if path == "/api/service/restart":
        unit = b.get("unit", "")

        def rs(job):
            rc = run_root([{"a": "restart_unit", "unit": unit, "title": f"{unit} neu starten"}], on_line=job.line)
            invalidate("services")
            return {"ok": rc == 0}
        return {"job": jobs.start(f"{unit} neu starten", rs).id}
    if path == "/api/settings":
        new = settings.update(b or {})
        if "autostart" in (b or {}).get("tray", {}):
            _apply_autostart(new)
        return new
    if path == "/api/services/ignore":
        unit = (b.get("unit") or "").strip()
        lst = set(settings.get().get("ignoredServices", []))
        if b.get("ignore", True):
            lst.add(unit)
        else:
            lst.discard(unit)
        settings.replace("ignoredServices", sorted(x for x in lst if x))
        insights.refresh()
        invalidate("services", "repairs")
        return {"ok": True, "ignored": sorted(lst)}
    if path == "/api/events/clear":
        guard.clear_events()
        return {"ok": True}
    if path == "/api/devices/update":
        return {"ok": guard.device_update(b.get("mac", ""), b.get("name"), b.get("trusted"))}
    if path == "/api/devices/forget":
        guard.device_forget(b.get("mac", ""))
        return {"ok": True}
    if path == "/api/speedtest/bg":
        guard.run_speedtest_bg()
        return {"ok": True}
    if path == "/api/maintenance/run":
        def mt(job):
            job.line("Automatische Pflege läuft …")
            r = guard.run_maintenance()
            job.line(f"{r['freed'] / 1e6:.0f} MB freigegeben: {', '.join(r['done'])}")
            return r
        return {"job": jobs.start("Automatische Pflege", mt).id}
    if path == "/api/files/map":
        def mp(job, p):
            r = files.map_scan(job, p)
            _last["map:" + r["path"]] = r
            return r
        return {"job": jobs.start("Speicherplatz-Karte", mp, b.get("path") or "/").id}
    if path == "/api/files/dupes":
        def dp(job):
            r = files.duplicates(job, b.get("roots") or None, float(b.get("minMb", 1)))
            _last["dupes"] = r
            return r
        return {"job": jobs.start("Duplikate suchen", dp).id}
    if path == "/api/files/large":
        def lg(job):
            r = files.large_old(job, b.get("roots") or None, float(b.get("minMb", 500)), int(b.get("days", 365)))
            _last["large"] = r
            return r
        return {"job": jobs.start("Große alte Dateien suchen", lg).id}
    if path == "/api/files/trash":
        r = files.trash(b.get("paths", []))
        invalidate("cleanscan")
        return r
    if path == "/api/report":
        return {"job": jobs.start("Bericht erstellen", report.create, sampler, insights, hist).id}
    if path == "/api/boot/toggle":
        unit, enable = b.get("unit", ""), bool(b.get("enable"))

        def bt(job):
            rc = run_root([{"a": "enable_unit" if enable else "disable_unit", "unit": unit,
                            "title": f"{unit} {'einschalten' if enable else 'abschalten'}"}], on_line=job.line)
            if rc == 0:
                lst = set(settings.get().get("bootDisabled", []))
                (lst.discard if enable else lst.add)(unit)
                settings.replace("bootDisabled", sorted(lst))
            invalidate("boot", "services")
            return {"ok": rc == 0}
        return {"job": jobs.start("Startdienst ändern", bt).id}
    if path == "/api/fanname":
        names = settings.get().get("fanNames", {})
        key, name = b.get("key", ""), (b.get("name") or "").strip()[:40]
        if name:
            names[key] = name
        else:
            names.pop(key, None)
        settings.replace("fanNames", names)
        return {"ok": True}
    if path == "/api/security/fix":
        fx = b.get("fix", "")
        import subprocess
        if fx == "open_mintupdate":
            subprocess.Popen(["mintupdate"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return {"ok": True, "msg": "Aktualisierungsverwaltung geöffnet"}
        if fx == "open_timeshift":
            subprocess.Popen(["timeshift-launcher"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return {"ok": True, "msg": "Timeshift geöffnet"}
        if fx == "lock_enable":
            subprocess.run(["gsettings", "set", "org.cinnamon.desktop.screensaver", "lock-enabled", "true"])
            invalidate("security")
            return {"ok": True, "msg": "Bildschirmsperre eingeschaltet"}
        if fx == "ufw_enable":
            def uf(job):
                rc = run_root([{"a": "ufw_enable", "title": "Firewall einschalten"}], on_line=job.line)
                invalidate("security")
                return {"ok": rc == 0}
            return {"job": jobs.start("Firewall einschalten", uf).id}
        return {"ok": False, "msg": "Unbekannte Aktion"}
    if path == "/api/refresh":
        invalidate(*list(_cache.keys()))
        insights.refresh()
        return {"ok": True}
    if path == "/api/pickfile":
        import shutil
        import subprocess
        if shutil.which("zenity"):
            cmd = ["zenity", "--file-selection", "--title=Programmdatei wählen", "--file-filter=Pakete (*.deb) | *.deb"]
        elif shutil.which("kdialog"):
            cmd = ["kdialog", "--getopenfilename", os.path.expanduser("~"), "*.deb"]
        else:
            return {"path": None, "error": "Kein Dateiauswahl-Dialog (zenity) installiert."}
        p = subprocess.run(cmd, capture_output=True, text=True)
        return {"path": p.stdout.strip() or None}
    if path == "/api/open":
        p = b.get("path", "")
        if p and os.path.exists(p):
            import subprocess
            subprocess.Popen(["xdg-open", p if os.path.isdir(p) else os.path.dirname(p)],
                             stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return {"ok": True}
        return {"ok": False}
    raise KeyError(path)


class Handler(BaseHTTPRequestHandler):
    server_version = "Cleana"

    def log_message(self, *a):
        pass

    def _send(self, code, body, ctype="application/json; charset=utf-8", cache=False):
        data = body if isinstance(body, bytes) else json.dumps(body, ensure_ascii=False, default=str).encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "max-age=3600" if cache else "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def _auth(self, q):
        tok = self.headers.get("X-Cleana-Token") or q.get("token")
        return secrets.compare_digest(tok or "", TOKEN)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if u.path.startswith("/api/"):
            if not self._auth(q):
                return self._send(403, {"error": "forbidden"})
            try:
                res = api_get(u.path, q)
                if isinstance(res, tuple) and res and res[0] == "FILE":
                    return self._thumb(res[1])
                return self._send(200, res)
            except KeyError:
                return self._send(404, {"error": "not found"})
            except Exception as ex:
                return self._send(500, {"error": str(ex)})
        # statische Dateien
        rel = "index.html" if u.path in ("/", "") else u.path.lstrip("/")
        base = ASSETS_DIR if rel.startswith("assets/") else WEB_DIR
        if rel.startswith("assets/"):
            rel = rel[len("assets/"):]
        fp = (base / rel).resolve()
        if not str(fp).startswith(str(base.resolve())) or not fp.is_file():
            return self._send(404, b"not found", "text/plain")
        ctype = mimetypes.guess_type(str(fp))[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript",):
            ctype += "; charset=utf-8"
        data = fp.read_bytes()
        if rel == "index.html":
            data = data.replace(b"<html", f'<html data-platform="{PLATFORM}"'.encode(), 1)
        self._send(200, data, ctype)

    def _thumb(self, path):
        p = os.path.realpath(path)
        if not p.lower().endswith(files.IMG_EXT) or not os.path.isfile(p) or os.path.getsize(p) > 40 * 1024 * 1024:
            return self._send(404, b"not found", "text/plain")
        ctype = mimetypes.guess_type(p)[0] or "application/octet-stream"
        with open(p, "rb") as f:
            self._send(200, f.read(), ctype, cache=True)

    def do_POST(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        if not self._auth(q):
            return self._send(403, {"error": "forbidden"})
        try:
            n = int(self.headers.get("Content-Length", 0))
            body = json.loads(self.rfile.read(n) or b"{}") if n else {}
            return self._send(200, api_post(u.path, body))
        except KeyError:
            return self._send(404, {"error": "not found"})
        except Exception as ex:
            return self._send(500, {"error": str(ex)})


def _launch_cmd():
    """Befehl, mit dem sich Cleana selbst startet (Quellcode oder gebautes Programm)."""
    import sys
    if getattr(sys, "frozen", False):
        return [sys.executable]
    return [sys.executable, str(APP_DIR.parent / "cleana.py")]


def _apply_autostart(st):
    """Autostart-Eintrag für den Hintergrund-Wächter anlegen/entfernen."""
    import os
    from pathlib import Path
    on = bool(st["tray"].get("autostart"))
    cmd = _launch_cmd() + ["--tray"]
    if IS_WIN:
        f = Path(os.environ.get("APPDATA", "")) / "Microsoft" / "Windows" / "Start Menu" / "Programs" / "Startup" / "Cleana.cmd"
        content = "@echo off\r\nstart \"\" " + " ".join(f'"{c}"' for c in cmd) + "\r\n"
    elif IS_MAC:
        f = Path.home() / "Library" / "LaunchAgents" / "de.noosmedia.cleana.plist"
        args = "".join(f"<string>{c}</string>" for c in cmd)
        content = ('<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" '
                   '"http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0"><dict>'
                   '<key>Label</key><string>de.noosmedia.cleana</string>'
                   f'<key>ProgramArguments</key><array>{args}</array><key>RunAtLoad</key><true/></dict></plist>\n')
    else:
        f = Path.home() / ".config" / "autostart" / "cleana-tray.desktop"
        appimage = os.environ.get("APPIMAGE")
        exe = f'"{appimage}" --tray' if appimage else " ".join(f'"{c}"' for c in cmd)
        content = ("[Desktop Entry]\nType=Application\nName=Cleana Wächter\nComment=Cleana im Hintergrund (Symbol neben der Uhr)\n"
                   f"Exec={exe}\nIcon=cleana\nX-GNOME-Autostart-enabled=true\nX-GNOME-Autostart-Delay=20\n")
    if on:
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(content)
    elif f.exists():
        f.unlink()


def start(port=0):
    global sampler, insights, hist, guard, netp
    sampler = sysinfo.Sampler()
    insights = tips.Insights()
    hist = history.History()
    sampler.history = hist
    guard = guardian.Guardian(sampler, insights, hist)
    netp = netproc.NetProc()
    srv = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    srv.daemon_threads = True
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    url = f"http://127.0.0.1:{srv.server_address[1]}/?token={TOKEN}"
    return srv, url
