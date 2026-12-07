"""Hintergrund-Wächter: Grenzwerte, neue Geräte, geplanter Speedtest, automatische Pflege, Meldungen."""
import glob
import os
import shutil
import subprocess
import threading
import time
from urllib.parse import unquote

import psutil

from . import network, settings
from .util import APP_DIR, HOME, dir_size, load_json, save_json

ICON = str(APP_DIR.parent / "assets" / "cleana.svg")


class _Job:
    """Minimaler Job-Ersatz für Hintergrundaufgaben ohne Oberfläche."""
    def __init__(self):
        self.log, self.progress, self.result, self.status = [], 0, None, "running"

    def line(self, t):
        self.log.append(t)


class Guardian:
    def __init__(self, sampler, insights, history):
        self.sampler, self.insights, self.history = sampler, insights, history
        self.events = load_json("events.json", [])
        state = load_json("guardian_state.json", {})
        self.last_sent = state.get("lastSent", {})   # dauerhaft – überlebt Neustarts von Cleana
        self.devices = load_json("devices.json", {})
        self.updates_seen = state.get("updatesSince")
        self.lock = threading.Lock()
        self.speed_running = False
        threading.Thread(target=self._loop, daemon=True).start()

    # ------------------------------------------------------------ Meldungen
    def event(self, level, title, text, key=None, notify=True, cooldown=None):
        s = settings.get()["notify"]
        cd = (cooldown if cooldown is not None else s.get("cooldownMin", 60)) * 60
        if key:
            if time.time() - self.last_sent.get(key, 0) < cd:
                return False
            self.last_sent[key] = time.time()
            self._save_state()
        ev = {"t": time.time(), "level": level, "title": title, "text": text}
        with self.lock:
            self.events.append(ev)
            self.events = self.events[-300:]
            save_json("events.json", self.events)
        if notify and s.get("enabled", True):
            urg = {"crit": "critical", "warn": "normal"}.get(level, "low")
            try:
                subprocess.Popen(["notify-send", "-a", "Cleana", "-i", ICON, "-u", urg, f"Cleana: {title}", text],
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            except Exception:
                pass
        return True

    def _save_state(self):
        # alte Einträge (älter als 30 Tage) wegräumen
        cut = time.time() - 30 * 86400
        self.last_sent = {k: v for k, v in self.last_sent.items() if v > cut}
        save_json("guardian_state.json", {"updatesSince": self.updates_seen, "lastSent": self.last_sent})

    def get_events(self):
        with self.lock:
            return list(reversed(self.events))

    def clear_events(self):
        with self.lock:
            self.events = []
            save_json("events.json", [])

    # ------------------------------------------------------------ Schleife
    def _loop(self):
        time.sleep(20)
        tick = 0
        while True:
            try:
                self._check_limits()
                if tick % 2 == 0:
                    self._check_devices()
                if tick % 10 == 0:
                    self._check_insights()
                    self._check_speedtest()
                    self._check_maintenance()
                if tick % 120 == 0:
                    self._check_forecast()
            except Exception as ex:  # noqa
                pass
            tick += 1
            time.sleep(30)

    def _check_limits(self):
        n = settings.get()["notify"]
        s = self.sampler.snapshot()
        if not s:
            return
        if s.get("cpuTemp") and s["cpuTemp"] >= n["cpuTemp"]:
            self.event("crit", "Prozessor sehr heiß", f"{s['cpuTemp']:.0f} °C (Grenze {n['cpuTemp']} °C).", "cputemp")
        g = s.get("gpu") or {}
        if g.get("temp") and g["temp"] >= n["gpuTemp"]:
            self.event("crit", "Grafikkarte sehr heiß", f"{g['temp']:.0f} °C (Grenze {n['gpuTemp']} °C).", "gputemp")
        if s.get("mem", 0) >= n["ramPct"]:
            self.event("warn", "Arbeitsspeicher fast voll", f"{s['mem']:.0f} % belegt.", "ram")
        for p in psutil.disk_partitions(all=False):
            if p.mountpoint.startswith(("/snap", "/boot")):
                continue
            try:
                u = psutil.disk_usage(p.mountpoint)
            except Exception:
                continue
            if u.percent >= n["diskPct"]:
                self.event("warn", f"Laufwerk {p.mountpoint} fast voll",
                           f"{u.percent:.0f} % belegt, nur noch {u.free / 1e9:.1f} GB frei.", "disk:" + p.mountpoint, cooldown=24 * 60)

    def _check_insights(self):
        n = settings.get()["notify"]
        ins = self.insights.get()
        if not ins:
            return
        if n.get("services") and ins.get("failed"):
            self.event("warn", "Systemdienst fehlgeschlagen", ", ".join(ins["failed"][:4]), "failed:" + ",".join(sorted(ins["failed"])),
                       cooldown=12 * 60)
        ups = ins.get("updates", 0)
        if ups:
            if not self.updates_seen:
                self.updates_seen = time.time()
                self._save_state()
            days = (time.time() - self.updates_seen) / 86400
            if days >= n.get("updatesDays", 7):
                self.event("info", f"{ups} Updates warten seit {days:.0f} Tagen", "In Cleana unter Reparatur & Updates installieren.",
                           "updates", cooldown=24 * 60)
        elif self.updates_seen:
            self.updates_seen = None
            self._save_state()
        if n.get("smart"):
            for dev, s in load_json("smart.json", {}).items():
                if s.get("passed") is False or (s.get("reallocated") or 0) > 0 or (s.get("pending") or 0) > 0:
                    self.event("crit", f"Laufwerk {dev} meldet Probleme", "SMART-Werte auffällig – Daten sichern!", "smart:" + dev,
                               cooldown=24 * 60)

    def _check_forecast(self):
        n = settings.get()["notify"]
        lim = n.get("diskForecastDays", 14)
        try:
            for d in self.history.disks():
                if d.get("daysLeft") is not None and d["daysLeft"] <= lim:
                    self.event("warn", f"{d['mount']} läuft bald voll", d["forecastNote"], "forecast:" + d["mount"], cooldown=24 * 60)
        except Exception:
            pass

    # ------------------------------------------------------------ Geräte
    def _check_devices(self):
        try:
            neigh = network.neighbors()
        except Exception:
            return
        first_run = not self.devices
        changed = False
        now = time.time()
        for d in neigh:
            mac = (d.get("mac") or "").lower()
            if not mac or mac == "00:00:00:00:00:00" or d["dev"].startswith(("docker", "br-", "veth", "virbr")):
                continue
            known = self.devices.get(mac)
            if known:
                known["last"] = now
                known["ip"] = d["ip"]
                if d.get("name") and not known.get("host"):
                    known["host"] = d["name"]
                changed = True
                continue
            self.devices[mac] = {"mac": mac, "ip": d["ip"], "host": d.get("name"), "name": "", "first": now, "last": now,
                                 "trusted": first_run}
            changed = True
            if not first_run and settings.get()["notify"].get("newDevice", True):
                self.event("warn", "Neues Gerät im Heimnetz", f"{d.get('name') or 'Unbekanntes Gerät'} · {d['ip']} · {mac}",
                           "dev:" + mac, cooldown=10 ** 6)
        if changed:
            save_json("devices.json", self.devices)

    def device_list(self):
        return sorted(self.devices.values(), key=lambda d: -d.get("last", 0))

    def device_update(self, mac, name=None, trusted=None):
        d = self.devices.get(mac.lower())
        if not d:
            return False
        if name is not None:
            d["name"] = name[:60]
        if trusted is not None:
            d["trusted"] = bool(trusted)
        save_json("devices.json", self.devices)
        return True

    def device_forget(self, mac):
        self.devices.pop(mac.lower(), None)
        save_json("devices.json", self.devices)

    # ------------------------------------------------------------ Speedtest
    def _check_speedtest(self):
        st = settings.get()["speedtest"]
        h = st.get("intervalHours", 0)
        if not h or self.speed_running:
            return
        if time.time() - st.get("last", 0) < h * 3600:
            return
        self.run_speedtest_bg()

    def run_speedtest_bg(self):
        self.speed_running = True

        def go():
            try:
                settings.update({"speedtest": {"last": time.time()}})
                j = _Job()
                res = network.speedtest(j)
                st = settings.get()["speedtest"]
                if res and res.get("entry"):
                    e = res["entry"]
                    cd = st.get("contractDown") or 0
                    if cd and e["download"] < cd * 0.5:
                        self.event("warn", "Internet deutlich langsamer als vereinbart",
                                   f"Gemessen {e['download']:.0f} Mbit/s statt {cd:.0f} Mbit/s ({e['download'] / cd * 100:.0f} %).", "speedlow",
                                   cooldown=6 * 60)
                    else:
                        self.event("info", "Geplanter Speedtest", f"↓ {e['download']:.0f} Mbit/s · ↑ {e['upload']:.0f} Mbit/s · Ping {e['latency']:.0f} ms",
                                   notify=False)
            finally:
                self.speed_running = False
        threading.Thread(target=go, daemon=True).start()

    # ------------------------------------------------------------ Automatische Pflege
    def _check_maintenance(self):
        m = settings.get()["maintenance"]
        if not m.get("enabled"):
            return
        if time.time() - m.get("last", 0) < m.get("intervalDays", 7) * 86400:
            return
        self.run_maintenance()

    def run_maintenance(self):
        m = settings.get()["maintenance"]
        freed = 0
        done = []
        H = str(HOME)
        skip = {"google-chrome", "chromium", "mozilla", "BraveSoftware", "huggingface", "cleana", "pip", "uv", "go-build",
                "yarn", "microsoft-edge", "vivaldi", "opera"}
        if m.get("cache"):
            base = f"{H}/.cache"
            for e in os.scandir(base) if os.path.isdir(base) else []:
                if e.name in skip or e.name == "thumbnails" or e.is_symlink():
                    continue
                try:
                    if e.is_dir(follow_symlinks=False):
                        s, _ = dir_size(e.path, 3)
                        shutil.rmtree(e.path, ignore_errors=True)
                    else:
                        s = e.stat().st_size
                        os.remove(e.path)
                    freed += s
                except Exception:
                    pass
            done.append("Programm-Cache")
        if m.get("thumbs"):
            p = f"{H}/.cache/thumbnails"
            if os.path.isdir(p):
                s, _ = dir_size(p, 3)
                for e in os.scandir(p):
                    shutil.rmtree(e.path, ignore_errors=True) if e.is_dir() else os.remove(e.path)
                freed += s
            done.append("Vorschaubilder")
        if m.get("trash"):
            freed += _empty_trash_older(m.get("trashDays", 30))
            done.append(f"Papierkorb älter als {m.get('trashDays', 30)} Tage")
        if m.get("tmp"):
            cutoff = time.time() - 7 * 86400
            for e in os.scandir("/tmp"):
                try:
                    st = e.stat(follow_symlinks=False)
                    if st.st_uid == os.getuid() and st.st_mtime < cutoff and not e.name.startswith(("ssh-", ".X", "systemd-", "claude-")):
                        if e.is_dir(follow_symlinks=False):
                            s, _ = dir_size(e.path, 1)
                            shutil.rmtree(e.path, ignore_errors=True)
                        else:
                            s = st.st_size
                            os.remove(e.path)
                        freed += s
                except Exception:
                    pass
            done.append("eigene temporäre Dateien älter als 7 Tage")
        settings.update({"maintenance": {"last": time.time()}})
        self.event("info", "Automatische Pflege erledigt", f"{freed / 1e6:.0f} MB freigegeben ({', '.join(done)}).", notify=True, cooldown=0)
        return {"freed": freed, "done": done}


def _empty_trash_older(days):
    """Papierkorb-Einträge löschen, die vor mehr als `days` Tagen gelöscht wurden."""
    freed = 0
    cutoff = time.time() - days * 86400
    trash_dirs = [str(HOME / ".local/share/Trash")] + glob.glob(f"/media/*/*/.Trash-{os.getuid()}")
    for t in trash_dirs:
        info = os.path.join(t, "info")
        files = os.path.join(t, "files")
        if not os.path.isdir(info):
            continue
        for f in glob.glob(f"{info}/*.trashinfo"):
            date = None
            for line in open(f, errors="replace"):
                if line.startswith("DeletionDate="):
                    try:
                        date = time.mktime(time.strptime(line.strip().split("=", 1)[1][:19], "%Y-%m-%dT%H:%M:%S"))
                    except Exception:
                        pass
            if date and date < cutoff:
                name = unquote(os.path.basename(f)[:-10])
                target = os.path.join(files, name)
                try:
                    if os.path.isdir(target) and not os.path.islink(target):
                        s, _ = dir_size(target, 3)
                        shutil.rmtree(target, ignore_errors=True)
                    elif os.path.lexists(target):
                        s = os.lstat(target).st_size
                        os.remove(target)
                    else:
                        s = 0
                    os.remove(f)
                    freed += s
                except Exception:
                    pass
    return freed
