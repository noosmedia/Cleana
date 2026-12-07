"""Tipps & Vorschläge – berechnet aus gemessenen Werten. Hintergrund-Analyse alle 5 Minuten."""
import glob
import os
import re
import threading
import time

import psutil

from . import network, repair, sysinfo
from .util import HOME, dir_size, read_file, run


def _h(n):
    for u in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024:
            return f"{n:.1f} {u}".replace(".", ",")
        n /= 1024
    return f"{n:.1f} PB"


class Insights:
    """Langsame Prüfungen im Hintergrund, damit die Oberfläche flüssig bleibt."""

    def __init__(self):
        self.data = {}
        self.lock = threading.Lock()
        self.event = threading.Event()
        threading.Thread(target=self._loop, daemon=True).start()

    def refresh(self):
        self.event.set()

    def _loop(self):
        time.sleep(3)
        while True:
            try:
                self._collect()
            except Exception as ex:  # noqa
                with self.lock:
                    self.data["error"] = str(ex)
            self.event.wait(300)
            self.event.clear()

    def _collect(self):
        d = {}
        s = sysinfo.services()
        from . import settings as _st
        ignored = set(_st.get().get("ignoredServices", []))
        d["failed"] = [x["unit"] for x in s["failed"] if x["unit"] not in ignored]
        d["failedIgnored"] = [x["unit"] for x in s["failed"] if x["unit"] in ignored]
        d["userFailed"] = [u for u in s["userFailed"] if u not in ignored]
        d["boot"] = s["boot"]
        u = sysinfo.updates()
        d["updates"] = len(u["apt"]) + len(u["flatpak"])
        d["updatesApt"] = len(u["apt"])
        d["updatesFlatpak"] = len(u["flatpak"])
        d["reboot"] = u["rebootRequired"]
        d["lastRefresh"] = u["lastRefresh"]
        d["cacheSize"] = dir_size(HOME / ".cache", 6)[0]
        d["trashSize"] = dir_size(HOME / ".local" / "share" / "Trash", 4)[0]
        d["aptCache"] = sum(os.path.getsize(f) for f in glob.glob("/var/cache/apt/archives/*.deb"))
        rc, out, _ = run(["journalctl", "--disk-usage"], timeout=10)
        m = re.search(r"take up ([\d.]+)([KMGT]?)", out)
        d["journal"] = int(float(m.group(1)) * {"": 1, "K": 1024, "M": 1024**2, "G": 1024**3, "T": 1024**4}[m.group(2)]) if m else 0
        rc, out, _ = run(["dpkg", "-l"], timeout=15)
        d["rcPackages"] = sum(1 for l in out.splitlines() if l.startswith("rc "))
        kernels = re.findall(r"^ii\s+linux-image-(\d\S+)", out, re.M)
        d["kernels"] = len(kernels)
        diag = repair.diagnose()
        d["repairs"] = [{"id": r["id"], "title": r["title"], "reason": r["reason"]} for r in diag["repairs"] if r["recommended"]]
        d["swappiness"] = int(read_file("/proc/sys/vm/swappiness", "60") or 60)
        d["autostart"] = sum(1 for a in sysinfo.autostart() if a["enabled"])
        rc, out, _ = run(["journalctl", "-b", "-p", "3", "--no-pager", "-q", "-o", "cat"], timeout=20)
        d["errors"] = len(out.splitlines())
        d["dnsMs"] = network.dns_time("cloudflare.com")
        d["wifi"] = network.wifi()
        d["checked"] = time.time()
        with self.lock:
            self.data = d

    def get(self):
        with self.lock:
            return dict(self.data)


def tips(sample, disks, ins, speed_hist):
    t = []

    def add(level, title, text, page=None, label=None, area="system"):
        t.append({"level": level, "title": title, "text": text, "page": page, "label": label, "area": area})

    # Speicherplatz
    for p in disks.get("partitions", []):
        if p["percent"] >= 90:
            add("crit", f"Laufwerk {p['mount']} ist fast voll", f"Nur noch {_h(p['free'])} frei ({p['percent']:.0f} % belegt). "
                "Unter 10 % freiem Platz wird das System langsam und Updates können scheitern.", "clean", "Jetzt bereinigen", "disk")
        elif p["percent"] >= 80:
            add("warn", f"{p['mount']} wird knapp", f"{p['percent']:.0f} % belegt, {_h(p['free'])} frei.", "storage", "Speicher ansehen", "disk")
    # RAM
    mem = sample.get("mem", 0)
    if mem > 85:
        add("warn", "Arbeitsspeicher fast voll", f"{mem:.0f} % belegt. Schließe ungenutzte Programme oder Browser-Tabs.",
            "processes", "Größte Verbraucher", "mem")
    if sample.get("swap", 0) > 40:
        add("warn", "System lagert viel aus", f"Auslagerungsspeicher zu {sample['swap']:.0f} % genutzt – das bremst. "
            "Mehr RAM oder weniger gleichzeitig offene Programme helfen.", "processes", "Prozesse ansehen", "mem")
    sw = ins.get("swappiness")
    if sw and sw >= 60 and sample.get("memTotal", 0) >= 15 * 1024**3:
        add("info", "Auslagerung früher als nötig", f"vm.swappiness steht auf {sw}. Bei {_h(sample['memTotal'])} RAM ist 10–20 "
            "üblich, damit länger im schnellen RAM gearbeitet wird (Einstellung: /etc/sysctl.d/).", None, None, "mem")
    # Temperatur
    ct = sample.get("cpuTemp")
    if ct and ct > 85:
        add("crit", "Prozessor sehr heiß", f"{ct:.0f} °C. Lüfter und Kühlkörper auf Staub prüfen, Wärmeleitpaste ggf. erneuern.",
            "health", "Sensoren", "temp")
    g = sample.get("gpu")
    if g and g.get("temp") and g["temp"] > 83:
        add("warn", "Grafikkarte heiß", f"{g['temp']:.0f} °C bei {g.get('util') or 0:.0f} % Last.", "health", "Sensoren", "temp")
    # Updates
    ups = ins.get("updates", 0)
    if ups:
        add("warn" if ups > 20 else "info", f"{ups} Updates verfügbar",
            f"{ins.get('updatesApt', 0)} Systempakete, {ins.get('updatesFlatpak', 0)} Flatpaks. Updates schließen Sicherheitslücken.",
            "repair", "Updates installieren", "updates")
    lr = ins.get("lastRefresh")
    if lr and time.time() - lr > 7 * 86400:
        add("info", "Paketquellen lange nicht eingelesen", f"Zuletzt vor {int((time.time() - lr) / 86400)} Tagen. "
            "Die Update-Anzeige ist dadurch evtl. veraltet.", "repair", "Quellen einlesen", "updates")
    if ins.get("reboot"):
        add("warn", "Neustart empfohlen", "Updates wurden installiert, die erst nach einem Neustart wirken.", None, None, "updates")
    # Dienste
    if ins.get("failed"):
        add("warn", f"{len(ins['failed'])} Systemdienst(e) fehlgeschlagen", ", ".join(ins["failed"][:5]),
            "startup", "Dienste ansehen", "services")
    # Reparaturen
    for r in ins.get("repairs", []):
        if r["id"] == "reset_failed":
            continue
        add("warn" if r["id"] in ("dpkg_configure", "apt_fix", "ufw_enable") else "info", r["title"], r["reason"],
            "repair", "Reparieren", "repair")
    # Bereinigung
    junk = ins.get("cacheSize", 0) + ins.get("trashSize", 0) + ins.get("aptCache", 0)
    if junk > 2 * 1024**3:
        add("info", f"{_h(junk)} lassen sich freigeben", f"Cache {_h(ins.get('cacheSize', 0))}, Papierkorb {_h(ins.get('trashSize', 0))}, "
            f"Paket-Downloads {_h(ins.get('aptCache', 0))}.", "clean", "Bereinigen", "clean")
    if ins.get("journal", 0) > 500 * 1024**2:
        add("info", "Systemprotokoll ist groß", f"Das Journal belegt {_h(ins['journal'])}. Auf 200 MB kürzen genügt.", "clean",
            "Bereinigen", "clean")
    if ins.get("kernels", 0) > 2:
        add("info", f"{ins['kernels']} Kernel installiert", "Alte Kernel belegen je etwa 300–400 MB in /boot und /usr. "
            "„Nicht mehr benötigte Pakete“ entfernt sie (der laufende bleibt).", "clean", "Bereinigen", "clean")
    if ins.get("rcPackages", 0) > 0:
        add("info", f"{ins['rcPackages']} Paket-Reste gefunden", "Konfigurationsdateien bereits deinstallierter Programme.",
            "programs", "Rückstände entfernen", "clean")
    # Autostart & Start
    if ins.get("autostart", 0) > 12:
        add("info", f"{ins['autostart']} Programme starten automatisch", "Weniger Autostart-Programme = schnellerer Start und mehr freier RAM.",
            "startup", "Autostart prüfen", "startup")
    m = re.search(r"= (?:(\d+)min )?([\d.]+)s", ins.get("boot", ""))
    if m:
        secs = int(m.group(1) or 0) * 60 + float(m.group(2))
        if secs > 60:
            add("info", f"Systemstart dauert {secs:.0f} s", "Unter „Autostart & Dienste“ siehst du, welche Dienste am meisten bremsen.",
                "startup", "Startzeit-Analyse", "startup")
    # Laufzeit
    up = sample.get("uptime", 0) / 86400
    if up > 14:
        add("info", f"Seit {up:.0f} Tagen nicht neu gestartet", "Ein Neustart aktiviert Kernel-Updates und gibt Speicher frei.", None, None, "system")
    # Fehler im Protokoll
    if ins.get("errors", 0) > 50:
        add("info", f"{ins['errors']} Fehlermeldungen seit dem Start", "Meist harmlos – bei Problemen lohnt ein Blick ins Protokoll.",
            "logs", "Protokoll öffnen", "system")
    # Netzwerk
    w = ins.get("wifi") or {}
    act = w.get("active") if w else None
    if act and act["signal"] < 45:
        add("warn", "Schwaches WLAN-Signal", f"„{act['ssid']}“ nur {act['signal']} %. Näher an den Router, 5-GHz-Band oder LAN-Kabel nutzen.",
            "network", "Netzwerk", "network")
    if ins.get("dnsMs") and ins["dnsMs"] > 150:
        add("info", "Langsame Namensauflösung", f"DNS-Anfrage dauerte {ins['dnsMs']:.0f} ms. Ein schneller DNS (z. B. 1.1.1.1 oder 9.9.9.9) "
            "kann Webseiten spürbar beschleunigen.", "network", "Netzwerk", "network")
    if speed_hist:
        last = speed_hist[-1]
        if last.get("latency", 0) > 60:
            add("info", "Hohe Latenz", f"Letzter Speedtest: {last['latency']:.0f} ms Ping – merkbar bei Spielen und Videoanrufen.",
                "speed", "Speedtest", "network")
    # Batterie
    b = sysinfo.battery()
    if b and b.get("health") and b["health"] < 70:
        add("warn", "Akku stark gealtert", f"Nur noch {b['health']:.0f} % der ursprünglichen Kapazität.", "health", "Details", "system")
    # Zombies
    z = sum(1 for p in psutil.process_iter(["status"]) if p.info["status"] == psutil.STATUS_ZOMBIE)
    if z > 3:
        add("info", f"{z} Zombie-Prozesse", "Beendete Prozesse, die nicht aufgeräumt wurden. Meist hilft das Neustarten des Elternprogramms.",
            "processes", "Prozesse", "system")
    if not t:
        add("good", "Alles im grünen Bereich", "Cleana hat aktuell nichts zu beanstanden. Weiter so!", None, None, "system")
    order = {"crit": 0, "warn": 1, "info": 2, "good": 3}
    t.sort(key=lambda x: order[x["level"]])
    return t
