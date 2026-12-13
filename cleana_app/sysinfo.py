"""Systemdaten: Hardware, Live-Werte, Verlauf, Prozesse, Laufwerke, Dienste."""
import collections
import datetime
import glob
import json
import os
import platform
import re
import socket
import threading
import time

import psutil

from .util import HOME, PLATFORM, load_json, read_file, run, save_json, which

HISTORY_LEN = 600  # 10 Minuten bei 1 s


class Sampler:
    """Misst jede Sekunde und hält einen Verlauf für die Diagramme."""

    def __init__(self):
        self.lock = threading.Lock()
        self.hist = collections.deque(maxlen=HISTORY_LEN)
        self.latest = {}
        self._last_net = None
        self._last_disk = None
        self._last_t = None
        self._gpu_cache = (0, None)
        self._traffic = load_json("traffic.json", {})
        self.history = None
        self._traffic_dirty = 0
        psutil.cpu_percent(percpu=True)
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self):
        while True:
            try:
                self._sample()
            except Exception:
                pass
            time.sleep(1.0)

    def gpu(self):
        t, val = self._gpu_cache
        if time.time() - t < 2 and val is not None:
            return val
        val = gpu_live()
        self._gpu_cache = (time.time(), val)
        return val

    def _sample(self):
        now = time.time()
        cpu_cores = psutil.cpu_percent(percpu=True)
        cpu = sum(cpu_cores) / max(1, len(cpu_cores))
        vm = psutil.virtual_memory()
        sw = psutil.swap_memory()
        net = psutil.net_io_counters()
        try:
            disk = psutil.disk_io_counters()
        except Exception:
            disk = None
        rx = tx = dr = dw = 0.0
        if self._last_t:
            dt = max(0.001, now - self._last_t)
            rx = max(0, net.bytes_recv - self._last_net.bytes_recv) / dt
            tx = max(0, net.bytes_sent - self._last_net.bytes_sent) / dt
            if disk and self._last_disk:
                dr = max(0, disk.read_bytes - self._last_disk.read_bytes) / dt
                dw = max(0, disk.write_bytes - self._last_disk.write_bytes) / dt
            self._count_traffic(rx * dt, tx * dt)
        self._last_t, self._last_net, self._last_disk = now, net, disk
        try:
            freq = psutil.cpu_freq()
            freq = round(freq.current) if freq else None
        except Exception:
            freq = None
        temps = cpu_temp()
        g = self.gpu()
        try:
            load = psutil.getloadavg()
        except Exception:
            load = (0.0, 0.0, 0.0)
        sample = {
            "t": now, "cpu": round(cpu, 1), "cores": [round(c, 1) for c in cpu_cores],
            "mem": round(vm.percent, 1), "memUsed": vm.total - vm.available, "memTotal": vm.total,
            "swap": round(sw.percent, 1), "swapUsed": sw.used, "swapTotal": sw.total,
            "rx": rx, "tx": tx, "rxTotal": net.bytes_recv, "txTotal": net.bytes_sent,
            "diskR": dr, "diskW": dw, "freq": freq, "cpuTemp": temps,
            "gpu": g, "load": [round(x, 2) for x in load],
            "procs": len(psutil.pids()), "uptime": now - psutil.boot_time(),
        }
        with self.lock:
            self.hist.append({k: sample[k] for k in ("t", "cpu", "mem", "swap", "rx", "tx", "diskR", "diskW", "cpuTemp")}
                             | {"gpuUtil": g["util"] if g else None, "gpuTemp": g["temp"] if g else None})
            self.latest = sample
        if self.history:
            try:
                self.history.add(sample)
            except Exception:
                pass

    def _count_traffic(self, rxb, txb):
        day = datetime.date.today().isoformat()
        d = self._traffic.setdefault(day, [0, 0])
        d[0] += rxb
        d[1] += txb
        self._traffic_dirty += 1
        if self._traffic_dirty >= 30:
            self._traffic_dirty = 0
            keys = sorted(self._traffic)[-90:]
            self._traffic = {k: self._traffic[k] for k in keys}
            try:
                save_json("traffic.json", self._traffic)
            except Exception:
                pass

    def traffic(self):
        return dict(self._traffic)

    def snapshot(self, history=False):
        with self.lock:
            out = dict(self.latest)
            if history:
                out["history"] = list(self.hist)
        return out


# ---------------------------------------------------------------- Sensoren

def cpu_temp():
    try:
        t = psutil.sensors_temperatures()
    except Exception:
        return None
    for key in ("k10temp", "coretemp", "zenpower", "cpu_thermal", "acpitz"):
        if key in t and t[key]:
            for e in t[key]:
                if e.label in ("Tctl", "Tdie", "Package id 0"):
                    return round(e.current, 1)
            return round(t[key][0].current, 1)
    return None


def all_sensors():
    out = []
    try:
        for chip, entries in psutil.sensors_temperatures().items():
            for e in entries:
                out.append({"chip": chip, "label": e.label or chip, "current": e.current,
                            "high": e.high, "critical": e.critical, "kind": "temp"})
    except Exception:
        pass
    try:
        for chip, entries in (psutil.sensors_fans() or {}).items():
            from . import settings as _st
            names = _st.get().get("fanNames", {})
            for i, e in enumerate(entries, 1):
                base = e.label or f"Lüfter {i}"
                key = f"{chip}:{i}"
                out.append({"chip": chip, "label": names.get(key) or base, "base": base, "key": key,
                            "custom": bool(names.get(key)), "current": e.current, "kind": "fan"})
    except Exception:
        pass
    g = gpu_live()
    if g and g.get("temp") is not None:
        out.append({"chip": "gpu", "label": g["name"], "current": g["temp"], "high": 83, "critical": 93, "kind": "temp"})
    return out


def gpu_live():
    if which("nvidia-smi"):
        rc, out, _ = run(["nvidia-smi", "--query-gpu=name,temperature.gpu,utilization.gpu,memory.used,memory.total,"
                          "power.draw,power.limit,fan.speed,clocks.gr,driver_version",
                          "--format=csv,noheader,nounits"], timeout=5)
        if rc == 0 and out.strip():
            p = [x.strip() for x in out.strip().splitlines()[0].split(",")]

            def num(x):
                try:
                    return float(x)
                except Exception:
                    return None
            return {"vendor": "NVIDIA", "name": p[0], "temp": num(p[1]), "util": num(p[2]),
                    "memUsed": num(p[3]), "memTotal": num(p[4]), "power": num(p[5]), "powerLimit": num(p[6]),
                    "fan": num(p[7]), "clock": num(p[8]), "driver": p[9]}
    # AMD / Intel über sysfs
    for card in sorted(glob.glob("/sys/class/drm/card?/device")):
        busy = read_file(f"{card}/gpu_busy_percent")
        if busy:
            temp = None
            for h in glob.glob(f"{card}/hwmon/hwmon*/temp1_input"):
                try:
                    temp = int(read_file(h)) / 1000
                except Exception:
                    pass
            mu = read_file(f"{card}/mem_info_vram_used")
            mt = read_file(f"{card}/mem_info_vram_total")
            return {"vendor": "AMD", "name": "AMD GPU", "temp": temp, "util": float(busy),
                    "memUsed": int(mu) / 2**20 if mu else None, "memTotal": int(mt) / 2**20 if mt else None,
                    "power": None, "powerLimit": None, "fan": None, "clock": None, "driver": "amdgpu"}
    return None


def gpu_processes():
    """Programme, die die NVIDIA-Grafikkarte nutzen, mit belegtem Grafikspeicher."""
    if not which("nvidia-smi"):
        return []
    rc, out, _ = run(["nvidia-smi"], timeout=6)
    items = []
    on = False
    for line in out.splitlines():
        if "Processes:" in line:
            on = True
            continue
        if not on:
            continue
        m = re.match(r"\|\s+(\d+)\s+\S+\s+\S+\s+(\d+)\s+(\S+)\s+(.+?)\s+(\d+)MiB\s*\|", line)
        if not m:
            continue
        pid = int(m.group(2))
        name = m.group(4).strip()
        cmd = ""
        try:
            pr = psutil.Process(pid)
            name = pr.name()
            cmd = " ".join(pr.cmdline())[:200]
        except Exception:
            pass
        typ = {"G": "Grafik", "C": "Berechnung", "C+G": "Grafik + Berechnung"}.get(m.group(3), m.group(3))
        items.append({"gpu": int(m.group(1)), "pid": pid, "type": typ, "name": name, "cmd": cmd, "mem": int(m.group(5)) * 1048576})
    items.sort(key=lambda x: -x["mem"])
    return items


# ---------------------------------------------------------------- Statische Infos

_static_cache = None


def static_info():
    global _static_cache
    if _static_cache:
        return _static_cache
    osr = {}
    for line in read_file("/etc/os-release").splitlines():
        if "=" in line:
            k, v = line.split("=", 1)
            osr[k] = v.strip('"')
    cpu_model = ""
    for line in read_file("/proc/cpuinfo").splitlines():
        if line.startswith("model name"):
            cpu_model = line.split(":", 1)[1].strip()
            break
    try:
        f = psutil.cpu_freq()
        fmax = round(f.max) if f and f.max else None
    except Exception:
        fmax = None
    dmi = lambda n: read_file(f"/sys/class/dmi/id/{n}")  # noqa
    gpus = []
    rc, out, _ = run(["lspci", "-mm"], timeout=5)
    for line in out.splitlines():
        if re.search(r'"(VGA|3D|Display)', line):
            parts = re.findall(r'"([^"]*)"', line)
            if len(parts) >= 3:
                gpus.append(f"{parts[1]} {parts[2]}")
    g = gpu_live()
    displays = []
    rc, out, _ = run(["xrandr", "--current"], timeout=5)
    for line in out.splitlines():
        m = re.match(r"(\S+) connected (primary )?(\d+x\d+)?", line)
        if m:
            displays.append({"name": m.group(1), "primary": bool(m.group(2)), "res": m.group(3) or "aus"})
    session = os.environ.get("XDG_SESSION_TYPE", "")
    desktop = os.environ.get("XDG_CURRENT_DESKTOP", "")
    mem_modules = []
    _static_cache = {
        "hostname": socket.gethostname(), "user": os.environ.get("USER") or os.environ.get("USERNAME", ""), "home": str(HOME), "platform": PLATFORM,
        "os": osr.get("PRETTY_NAME", platform.system()), "osBase": osr.get("UBUNTU_CODENAME", ""),
        "kernel": platform.release(), "arch": platform.machine(),
        "desktop": desktop, "session": session,
        "cpu": cpu_model, "cores": psutil.cpu_count(logical=False), "threads": psutil.cpu_count(),
        "cpuMaxMHz": fmax,
        "memTotal": psutil.virtual_memory().total, "swapTotal": psutil.swap_memory().total,
        "board": f"{dmi('board_vendor')} {dmi('board_name')}".strip(),
        "bios": f"{dmi('bios_vendor')} {dmi('bios_version')} ({dmi('bios_date')})".strip(),
        "product": "" if "System manufacturer" in dmi("sys_vendor") or "To Be Filled" in dmi("sys_vendor")
        else f"{dmi('sys_vendor')} {dmi('product_name')}".strip(),
        "gpus": gpus, "gpuDriver": g["driver"] if g else None, "gpuVram": g["memTotal"] if g else None,
        "displays": displays, "memModules": mem_modules,
        "bootTime": psutil.boot_time(), "python": platform.python_version(),
        "shell": os.environ.get("SHELL", ""),
    }
    return _static_cache


# ---------------------------------------------------------------- Prozesse

def processes():
    out = []
    ncpu = psutil.cpu_count() or 1
    for p in psutil.process_iter(["pid", "name", "username", "cpu_percent", "memory_info", "status",
                                  "create_time", "cmdline", "num_threads"]):
        try:
            i = p.info
            out.append({
                "pid": i["pid"], "name": i["name"], "user": i["username"],
                "cpu": round((i["cpu_percent"] or 0) / ncpu, 1),
                "mem": i["memory_info"].rss if i["memory_info"] else 0,
                "status": i["status"], "threads": i["num_threads"],
                "started": i["create_time"],
                "cmd": " ".join(i["cmdline"] or [])[:300],
            })
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
    out.sort(key=lambda x: (x["cpu"], x["mem"]), reverse=True)
    return out


def kill_process(pid, force=False):
    try:
        p = psutil.Process(int(pid))
        if p.pid in (1, os.getpid()):
            return False, "Dieser Prozess darf nicht beendet werden."
        if force:
            p.kill()
        else:
            p.terminate()
        return True, f"{p.name()} ({pid}) wurde beendet."
    except psutil.AccessDenied:
        return False, "Keine Berechtigung (Prozess gehört einem anderen Benutzer)."
    except psutil.NoSuchProcess:
        return False, "Prozess existiert nicht mehr."


# ---------------------------------------------------------------- Laufwerke

def disks():
    parts = []
    seen = set()
    for p in psutil.disk_partitions(all=False):
        if p.mountpoint in seen or p.fstype in ("squashfs", "overlay") or p.mountpoint.startswith("/snap"):
            continue
        seen.add(p.mountpoint)
        try:
            u = psutil.disk_usage(p.mountpoint)
        except Exception:
            continue
        parts.append({"device": p.device, "mount": p.mountpoint, "fs": p.fstype,
                      "total": u.total, "used": u.used, "free": u.free, "percent": u.percent})
    rc, out, _ = run(["lsblk", "-J", "-b", "-o", "NAME,MODEL,SIZE,ROTA,TYPE,TRAN,SERIAL,FSTYPE,MOUNTPOINT,LABEL,VENDOR"], timeout=8)
    phys = []
    try:
        for d in json.loads(out)["blockdevices"]:
            if d.get("type") != "disk" or d["name"].startswith(("loop", "zram", "ram")):
                continue
            kind = "NVMe" if d["name"].startswith("nvme") else ("HDD" if d.get("rota") in (True, "1", 1) else "SSD")
            if d.get("tran") == "usb":
                kind += " (USB)"
            phys.append({"name": d["name"], "model": (d.get("model") or "").strip(), "size": int(d.get("size") or 0),
                         "kind": kind, "serial": d.get("serial"), "tran": d.get("tran"),
                         "children": [{"name": c["name"], "fs": c.get("fstype"), "mount": c.get("mountpoint"),
                                       "size": int(c.get("size") or 0), "label": c.get("label")}
                                      for c in d.get("children", [])],
                         "temp": disk_temp(d["name"]), "smart": smart_cache().get(d["name"])})
    except Exception:
        pass
    io = {}
    try:
        for name, c in psutil.disk_io_counters(perdisk=True).items():
            io[name] = {"read": c.read_bytes, "write": c.write_bytes}
    except Exception:
        pass
    return {"partitions": parts, "physical": phys, "io": io}


def disk_temp(name):
    try:
        t = psutil.sensors_temperatures()
    except Exception:
        return None
    # NVMe-Sensoren über hwmon dem Gerät zuordnen
    for hw in glob.glob(f"/sys/block/{name}/device/hwmon*/temp1_input") + \
            glob.glob(f"/sys/block/{name}/device/device/hwmon/hwmon*/temp1_input") + \
            glob.glob(f"/sys/class/nvme/{name[:-2]}/hwmon*/temp1_input"):
        try:
            return int(read_file(hw)) / 1000
        except Exception:
            pass
    for hw in glob.glob(f"/sys/block/{name}/device/hwmon/hwmon*/temp1_input"):
        try:
            return int(read_file(hw)) / 1000
        except Exception:
            pass
    return None


def smart_cache():
    data = load_json("smart.json", {})
    for v in data.values():
        # Abnutzung aus älteren Cleana-Versionen war bei SATA-SSDs evtl. falsch berechnet → verwerfen
        if v.get("v", 1) < 2 and v.get("spare") is None:
            v.pop("wear", None)
    return data


def store_smart(results):
    save_json("smart.json", results)


def parse_smart(dev, data):
    """smartctl -j Ausgabe auf das Wichtigste reduzieren."""
    try:
        d = json.loads(data)
    except Exception:
        return None
    r = {"passed": d.get("smart_status", {}).get("passed"), "checked": time.time(),
         "model": d.get("model_name"), "hours": d.get("power_on_time", {}).get("hours"),
         "cycles": d.get("power_cycle_count"), "temp": d.get("temperature", {}).get("current")}
    nv = d.get("nvme_smart_health_information_log")
    if nv:
        r.update({"wear": nv.get("percentage_used"), "spare": nv.get("available_spare"),
                  "mediaErrors": nv.get("media_errors"), "unsafeShutdowns": nv.get("unsafe_shutdowns"),
                  "written": (nv.get("data_units_written") or 0) * 512000})
    attrs, norm = {}, {}
    r["v"] = 2
    for a in d.get("ata_smart_attributes", {}).get("table", []):
        attrs[a["name"]] = a.get("raw", {}).get("value")
        norm[a["name"]] = a.get("value")
    if attrs:
        r["reallocated"] = attrs.get("Reallocated_Sector_Ct")
        r["pending"] = attrs.get("Current_Pending_Sector")
        r["uncorrectable"] = attrs.get("Offline_Uncorrectable")
        # Normierter Wert (100 = neu) ist bei allen Herstellern "verbleibend"; der Rohwert nicht
        # (Crucial meldet dort z. B. den verbrauchten Anteil).
        for name in ("Percent_Lifetime_Remain", "Wear_Leveling_Count", "Media_Wearout_Indicator", "SSD_Life_Left"):
            if norm.get(name) is not None and 0 < norm[name] <= 100:
                r["wear"] = 100 - norm[name]
                break
        lbas = attrs.get("Total_LBAs_Written")
        if lbas:
            r["written"] = lbas * 512
    return r


# ---------------------------------------------------------------- Batterie

def battery():
    try:
        b = psutil.sensors_battery()
    except Exception:
        b = None
    if not b:
        return None
    out = {"percent": round(b.percent, 1), "plugged": b.power_plugged,
           "secsLeft": b.secsleft if b.secsleft not in (psutil.POWER_TIME_UNKNOWN, psutil.POWER_TIME_UNLIMITED) else None}
    for bat in glob.glob("/sys/class/power_supply/BAT*"):
        full = read_file(f"{bat}/energy_full") or read_file(f"{bat}/charge_full")
        design = read_file(f"{bat}/energy_full_design") or read_file(f"{bat}/charge_full_design")
        if full and design:
            out["health"] = round(int(full) / int(design) * 100, 1)
        out["cycles"] = read_file(f"{bat}/cycle_count") or None
    return out


# ---------------------------------------------------------------- Autostart & Dienste

AUTOSTART_DIRS = [HOME / ".config" / "autostart", "/etc/xdg/autostart"]


def _parse_desktop(path):
    d = {}
    for line in read_file(path).splitlines():
        if line.startswith("[") and d:
            break
        if "=" in line and not line.startswith("#"):
            k, v = line.split("=", 1)
            d.setdefault(k.strip(), v.strip())
    return d


def autostart():
    entries = {}
    for base in AUTOSTART_DIRS[::-1]:
        for f in sorted(glob.glob(f"{base}/*.desktop")):
            d = _parse_desktop(f)
            name = os.path.basename(f)
            enabled = d.get("Hidden", "false").lower() != "true" and \
                d.get("X-GNOME-Autostart-enabled", "true").lower() != "false"
            only = d.get("OnlyShowIn", "")
            notin = d.get("NotShowIn", "")
            de = os.environ.get("XDG_CURRENT_DESKTOP", "")
            if only and not any(x and x in de for x in only.split(";")):
                continue
            if notin and any(x and x in de for x in notin.split(";")):
                continue
            entries[name] = {"file": name, "name": d.get("Name", name), "exec": d.get("Exec", ""),
                             "comment": d.get("Comment", ""), "enabled": enabled,
                             "user": str(base).startswith(str(HOME)), "icon": d.get("Icon", "")}
    return sorted(entries.values(), key=lambda e: (not e["enabled"], e["name"].lower()))


def set_autostart(file, enabled):
    file = os.path.basename(file)
    if not file.endswith(".desktop"):
        return False, "Ungültiger Eintrag"
    user_path = HOME / ".config" / "autostart" / file
    sys_path = f"/etc/xdg/autostart/{file}"
    user_path.parent.mkdir(parents=True, exist_ok=True)
    if user_path.exists():
        text = user_path.read_text(errors="replace")
    elif os.path.exists(sys_path):
        text = read_file(sys_path) + "\n"
    else:
        return False, "Eintrag nicht gefunden"
    lines = [l for l in text.splitlines() if not l.startswith(("Hidden=", "X-GNOME-Autostart-enabled="))]
    # Schlüssel in den [Desktop Entry]-Block einfügen
    idx = next((i for i, l in enumerate(lines) if l.strip() == "[Desktop Entry]"), -1)
    ins = ["X-GNOME-Autostart-enabled=" + ("true" if enabled else "false"), "Hidden=" + ("false" if enabled else "true")]
    lines[idx + 1:idx + 1] = ins
    user_path.write_text("\n".join(lines) + "\n")
    return True, ("Aktiviert" if enabled else "Deaktiviert")


def services():
    rc, out, _ = run(["systemctl", "list-units", "--type=service", "--all", "--no-pager", "--plain",
                      "--no-legend", "--output=json"], timeout=10)
    items = []
    try:
        for u in json.loads(out):
            items.append({"unit": u["unit"], "load": u["load"], "active": u["active"], "sub": u["sub"],
                          "desc": u["description"]})
    except Exception:
        for line in out.splitlines():
            p = line.split(None, 4)
            if len(p) >= 4:
                items.append({"unit": p[0], "load": p[1], "active": p[2], "sub": p[3], "desc": p[4] if len(p) > 4 else ""})
    failed = [s for s in items if s["active"] == "failed"]
    rc, out, _ = run(["systemctl", "--user", "--failed", "--no-legend", "--plain"], timeout=10)
    user_failed = [l.split()[0] for l in out.splitlines() if l.strip()]
    rc, out, _ = run(["systemd-analyze"], timeout=10)
    boot = out.strip().splitlines()[0] if out.strip() else ""
    rc, out, _ = run(["systemd-analyze", "blame", "--no-pager"], timeout=15)
    blame = []
    for line in out.splitlines()[:15]:
        p = line.strip().split(None, 1)
        if len(p) == 2:
            blame.append({"time": p[0], "unit": p[1]})
    return {"services": items, "failed": failed, "userFailed": user_failed, "boot": boot, "blame": blame,
            "running": sum(1 for s in items if s["sub"] == "running")}


# ---------------------------------------------------------------- Updates & Protokolle

def updates():
    rc, out, _ = run(["apt", "list", "--upgradable"], timeout=30)
    apt_up = []
    for line in out.splitlines():
        m = re.match(r"([^/]+)/\S+ (\S+) \S+ \[upgradable from: ([^\]]+)\]", line)
        if m:
            apt_up.append({"name": m.group(1), "new": m.group(2), "old": m.group(3)})
    flat = []
    if which("flatpak"):
        rc, out, _ = run(["flatpak", "remote-ls", "--updates", "--columns=application,version"], timeout=40)
        for line in out.splitlines():
            if line.strip():
                p = line.split("\t")
                flat.append({"name": p[0], "new": p[1] if len(p) > 1 else ""})
    stamp = None
    for f in ("/var/lib/apt/periodic/update-success-stamp", "/var/lib/apt/lists/partial", "/var/cache/apt/pkgcache.bin"):
        if os.path.exists(f):
            stamp = os.path.getmtime(f)
            break
    reboot = os.path.exists("/var/run/reboot-required")
    return {"apt": apt_up, "flatpak": flat, "lastRefresh": stamp, "rebootRequired": reboot}


def logs(prio=3, limit=150):
    rc, out, _ = run(["journalctl", "-b", "-p", str(int(prio)), "-n", str(int(limit)), "-o", "json", "--no-pager"], timeout=20)
    items = []
    for line in out.splitlines():
        try:
            j = json.loads(line)
        except Exception:
            continue
        msg = j.get("MESSAGE")
        if isinstance(msg, list):
            try:
                msg = bytes(msg).decode("utf-8", "replace")
            except Exception:
                msg = str(msg)
        items.append({"t": int(j.get("__REALTIME_TIMESTAMP", 0)) / 1e6, "prio": int(j.get("PRIORITY", 6)),
                      "unit": j.get("_SYSTEMD_UNIT") or j.get("SYSLOG_IDENTIFIER") or j.get("_COMM") or "kernel",
                      "msg": (msg or "")[:500]})
    items.reverse()
    rc, out, _ = run(["journalctl", "--disk-usage"], timeout=10)
    m = re.search(r"take up ([\d.,]+\s*\S+)", out)
    return {"items": items, "journalSize": m.group(1) if m else None}


# ---------------------------------------------------------------- Gesundheitswert

def health(sample, disk_info, extra):
    """Gesundheitswert 0–100 mit nachvollziehbaren Abzügen."""
    score = 100.0
    reasons = []

    def minus(pts, why, area):
        nonlocal score
        if pts > 0:
            score -= pts
            reasons.append({"points": round(pts), "why": why, "area": area})

    cpu = sample.get("cpu", 0)
    if cpu > 85:
        minus(10, f"Prozessor stark ausgelastet ({cpu:.0f} %)", "cpu")
    elif cpu > 60:
        minus(4, f"Prozessor erhöht ausgelastet ({cpu:.0f} %)", "cpu")
    mem = sample.get("mem", 0)
    if mem > 90:
        minus(14, f"Arbeitsspeicher fast voll ({mem:.0f} %)", "mem")
    elif mem > 75:
        minus(6, f"Arbeitsspeicher hoch belegt ({mem:.0f} %)", "mem")
    if sample.get("swap", 0) > 50:
        minus(5, f"Auslagerungsspeicher stark genutzt ({sample['swap']:.0f} %)", "mem")
    t = sample.get("cpuTemp")
    if t and t > 90:
        minus(15, f"CPU sehr heiß ({t:.0f} °C)", "temp")
    elif t and t > 80:
        minus(7, f"CPU warm ({t:.0f} °C)", "temp")
    g = sample.get("gpu")
    if g and g.get("temp") and g["temp"] > 85:
        minus(8, f"Grafikkarte heiß ({g['temp']:.0f} °C)", "temp")
    for p in disk_info.get("partitions", []):
        if p["percent"] > 95:
            minus(14, f"{p['mount']} fast voll ({p['percent']:.0f} %)", "disk")
        elif p["percent"] > 85:
            minus(6, f"{p['mount']} wird knapp ({p['percent']:.0f} %)", "disk")
    for d in disk_info.get("physical", []):
        s = d.get("smart") or {}
        if s.get("passed") is False:
            minus(25, f"SMART-Warnung bei {d['name']} ({d['model']})", "disk")
        if (s.get("reallocated") or 0) > 0 or (s.get("pending") or 0) > 0:
            minus(10, f"Defekte Sektoren auf {d['name']}", "disk")
        if (s.get("wear") or 0) > 80:
            minus(8, f"SSD {d['name']} stark abgenutzt ({s['wear']} %)", "disk")
    failed = extra.get("failed", 0)
    if failed:
        minus(min(12, 4 * failed), f"{failed} Systemdienst(e) fehlgeschlagen", "services")
    ups = extra.get("updates", 0)
    if ups > 30:
        minus(8, f"{ups} Updates ausstehend", "updates")
    elif ups > 0:
        minus(3, f"{ups} Updates ausstehend", "updates")
    if extra.get("reboot"):
        minus(4, "Neustart nach Updates erforderlich", "updates")
    up_days = sample.get("uptime", 0) / 86400
    if up_days > 21:
        minus(4, f"Seit {up_days:.0f} Tagen kein Neustart", "system")
    score = max(0, min(100, score))
    label = "Hervorragend" if score >= 90 else "Gut" if score >= 75 else "Befriedigend" if score >= 55 else "Kritisch"
    return {"score": round(score), "label": label, "reasons": reasons}
