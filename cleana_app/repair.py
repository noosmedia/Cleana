"""Reparaturen mit Selbstdiagnose."""
import glob
import os
import re
import shlex
import shutil
import time

from .util import DATA_DIR, HOME, IS_LINUX, read_file, run, run_root

REPAIRS = [
    {"id": "dpkg_configure", "title": "Unterbrochene Installationen abschließen", "group": "Pakete", "root": True,
     "desc": "Führt dpkg --configure -a aus – hilft, wenn eine Installation oder ein Update abgebrochen wurde."},
    {"id": "apt_fix", "title": "Defekte Paketabhängigkeiten reparieren", "group": "Pakete", "root": True,
     "desc": "apt --fix-broken install und --fix-missing: installiert fehlende Abhängigkeiten nach."},
    {"id": "apt_locks", "title": "Hängende Paketsperren lösen", "group": "Pakete", "root": True,
     "desc": "Entfernt verwaiste Sperrdateien, wenn die Aktualisierungsverwaltung „gesperrt“ meldet (nur wenn kein Prozess sie nutzt)."},
    {"id": "apt_update", "title": "Paketquellen neu einlesen", "group": "Pakete", "root": True,
     "desc": "apt update – aktualisiert die Liste verfügbarer Programme und Updates."},
    {"id": "apt_upgrade", "title": "Alle Updates installieren", "group": "Pakete", "root": True,
     "desc": "Paketquellen einlesen und alle verfügbaren Updates installieren (apt full-upgrade).", "chain": ["apt_update", "apt_upgrade"]},
    {"id": "flatpak_update", "title": "Flatpaks aktualisieren", "group": "Pakete", "root": True,
     "desc": "Aktualisiert alle systemweit installierten Flatpak-Programme."},
    {"id": "restart_network", "title": "Netzwerk neu starten", "group": "Netzwerk", "root": True,
     "desc": "Startet den NetworkManager neu – hilft bei hängendem WLAN/LAN. Verbindung ist kurz weg."},
    {"id": "flush_dns", "title": "DNS-Zwischenspeicher leeren", "group": "Netzwerk", "root": True,
     "desc": "Leert den DNS-Cache – hilft, wenn Webseiten nicht oder falsch aufgelöst werden."},
    {"id": "reset_failed", "title": "Fehlgeschlagene Dienste zurücksetzen", "group": "System", "root": True,
     "desc": "Setzt den Fehlerstatus von systemd-Diensten zurück (systemctl reset-failed)."},
    {"id": "time_sync", "title": "Uhrzeit synchronisieren", "group": "System", "root": True,
     "desc": "Schaltet die automatische Zeitsynchronisierung ein und startet sie neu."},
    {"id": "fix_home_owner", "title": "Dateirechte im Benutzerordner reparieren", "group": "System", "root": True,
     "desc": "Gibt versehentlich root gehörende Dateien in ~/.config, ~/.local und ~/.cache an dich zurück (z. B. nach „sudo“-Starts)."},
    {"id": "fstrim", "title": "SSDs jetzt optimieren (TRIM)", "group": "Laufwerke", "root": True,
     "desc": "Teilt den SSDs freie Blöcke mit (fstrim -av). Hält die Schreibleistung hoch."},
    {"id": "enable_fstrim", "title": "Automatisches SSD-TRIM einschalten", "group": "Laufwerke", "root": True,
     "desc": "Aktiviert den wöchentlichen TRIM-Zeitplan (fstrim.timer)."},
    {"id": "update_initramfs", "title": "Start-Abbild neu erstellen", "group": "Start", "root": True,
     "desc": "update-initramfs -u – nach Treiber- oder Kernelproblemen."},
    {"id": "update_grub", "title": "Bootmenü neu erstellen", "group": "Start", "root": True,
     "desc": "update-grub – nimmt neue/entfernte Kernel und Systeme ins Startmenü auf."},
    {"id": "ufw_enable", "title": "Firewall einschalten", "group": "Sicherheit", "root": True,
     "desc": "Aktiviert die Firewall (ufw). Eingehende Verbindungen werden blockiert, ausgehende erlaubt."},
    {"id": "timeshift_create", "title": "Wiederherstellungspunkt jetzt anlegen", "group": "Sicherung", "root": True,
     "desc": "Erstellt sofort eine Timeshift-Systemsicherung. Bei Problemen lässt sich das System auf diesen Stand zurücksetzen."},
    {"id": "font_cache", "title": "Schriftarten-Cache neu aufbauen", "group": "Oberfläche", "root": False,
     "desc": "fc-cache -f – hilft bei fehlenden oder falsch dargestellten Schriften."},
    {"id": "desktop_db", "title": "Programmmenü auffrischen", "group": "Oberfläche", "root": False,
     "desc": "Aktualisiert Menü-Datenbank und Symbol-Cache für eigene Programme."},
    {"id": "broken_links", "title": "Defekte Verknüpfungen entfernen", "group": "Oberfläche", "root": False,
     "desc": "Entfernt Menüeinträge und Links, deren Programm nicht mehr existiert (mit Sicherung)."},
]
BY_ID = {r["id"]: r for r in REPAIRS}


def _broken_items():
    items = []
    for d in (HOME / ".local" / "bin", HOME / ".local" / "share" / "applications", HOME / ".config" / "autostart"):
        if not d.exists():
            continue
        for e in os.scandir(d):
            if e.is_symlink() and not os.path.exists(e.path):
                items.append(e.path)
            elif e.name.endswith(".desktop") and e.is_file():
                ex = ""
                for line in read_file(e.path).splitlines():
                    if line.startswith("Exec="):
                        ex = line[5:]
                        break
                try:
                    parts = shlex.split(ex)
                except ValueError:
                    parts = ex.split()
                parts = [p for p in parts if not re.match(r"^[A-Z_]+=", p) and p != "env"]
                if not parts:
                    continue
                prog = parts[0]
                if prog in ("sh", "bash", "flatpak", "python3", "python") or prog.startswith("%"):
                    continue
                if os.path.isabs(prog):
                    if not os.path.exists(prog):
                        items.append(e.path)
                elif not shutil.which(prog):
                    items.append(e.path)
    return items


def diagnose():
    """Prüft das System und liefert empfohlene Reparaturen mit Begründung."""
    if not IS_LINUX:
        return {"repairs": [], "checked": time.time(), "recommendedCount": 0, "unsupported": True}
    rec = {}
    rc, out, _ = run(["dpkg", "--audit"], timeout=20)
    if out.strip():
        rec["dpkg_configure"] = "dpkg meldet unvollständig installierte Pakete."
    rc, out, err = run(["apt-get", "check"], timeout=30)
    if rc != 0 and "lock" not in (out + err).lower():
        rec["apt_fix"] = "apt-get check meldet defekte Abhängigkeiten."
    rc, out, _ = run(["systemctl", "--failed", "--no-legend", "--plain"], timeout=10)
    from . import settings as _st
    ignored = set(_st.get().get("ignoredServices", []))
    failed = [l.split()[0] for l in out.splitlines() if l.strip() and l.split()[0] not in ignored]
    if failed:
        rec["reset_failed"] = "Fehlgeschlagen: " + ", ".join(failed[:5])
    rc, out, _ = run(["timedatectl", "show", "-p", "NTPSynchronized", "-p", "NTP"], timeout=5)
    if "NTPSynchronized=no" in out or "NTP=no" in out:
        rec["time_sync"] = "Die Uhrzeit wird nicht automatisch synchronisiert."
    rc, out, _ = run(["systemctl", "is-enabled", "fstrim.timer"], timeout=5)
    has_ssd = any(read_file(f) == "0" for f in glob.glob("/sys/block/*/queue/rotational")
                  if not re.search(r"/(loop|zram|ram)", f))
    if has_ssd and out.strip() != "enabled":
        rec["enable_fstrim"] = "SSD erkannt, aber automatisches TRIM ist aus."
    root_owned = 0
    for sub in (".config", ".local/share", ".cache"):
        rc, out, _ = run(["find", str(HOME / sub), "-maxdepth", "3", "-user", "root", "-print", "-quit"], timeout=10)
        if out.strip():
            root_owned += 1
    if root_owned:
        rec["fix_home_owner"] = "In deinem Benutzerordner liegen Dateien, die root gehören."
    ufw = read_file("/etc/ufw/ufw.conf")
    if shutil.which("ufw") and "ENABLED=yes" not in ufw:
        rec["ufw_enable"] = "Die Firewall ist ausgeschaltet."
    broken = _broken_items()
    if broken:
        rec["broken_links"] = f"{len(broken)} defekte Verknüpfung(en) gefunden."
    out_list = []
    for r in REPAIRS:
        x = dict(r)
        x["recommended"] = r["id"] in rec
        x["reason"] = rec.get(r["id"])
        out_list.append(x)
    return {"repairs": out_list, "checked": time.time(), "recommendedCount": len(rec)}


def run_repair(job, rid):
    r = BY_ID.get(rid)
    if not r:
        job.status = "error"
        job.line("Unbekannte Reparatur")
        return None
    job.line(f"Starte: {r['title']}")
    ok = True
    if r["root"]:
        chain = r.get("chain", [rid])
        acts = [{"a": a, "title": BY_ID.get(a, r)["title"]} for a in chain]
        from . import settings as _st
        if rid in ("apt_upgrade", "apt_fix", "dpkg_configure", "update_grub", "update_initramfs") and _st.get()["timeshift"].get("beforeRisky"):
            acts.insert(0, {"a": "timeshift_create", "comment": f"Cleana: vor {r['title']}"[:80], "title": "Timeshift-Wiederherstellungspunkt anlegen"})
        rc = run_root(acts, on_line=job.line)
        ok = rc == 0
        if rid == "flatpak_update":
            rc, out, err = run(["flatpak", "update", "-y", "--user"], timeout=1800)
            job.line((out + err).strip()[-2000:] or "Benutzer-Flatpaks aktuell.")
    elif rid == "font_cache":
        rc, out, err = run(["fc-cache", "-f"], timeout=300)
        job.line(out or err or "Schriftarten-Cache neu aufgebaut.")
        ok = rc == 0
    elif rid == "desktop_db":
        apps = HOME / ".local" / "share" / "applications"
        apps.mkdir(parents=True, exist_ok=True)
        rc, out, err = run(["update-desktop-database", str(apps)], timeout=60)
        job.line(out or err or "Menü-Datenbank aktualisiert.")
        icons = HOME / ".local" / "share" / "icons" / "hicolor"
        if icons.exists():
            run(["gtk-update-icon-cache", "-f", "-t", str(icons)], timeout=60)
            job.line("Symbol-Cache aktualisiert.")
        ok = rc == 0
    elif rid == "broken_links":
        items = _broken_items()
        bdir = DATA_DIR / "backups" / ("verknuepfungen-" + time.strftime("%Y%m%d-%H%M%S"))
        bdir.mkdir(parents=True, exist_ok=True)
        for p in items:
            try:
                shutil.move(p, bdir / os.path.basename(p))
                job.line(f"  entfernt: {p}")
            except Exception as ex:
                job.line(f"  übersprungen: {p} ({ex})")
        job.line(f"{len(items)} Einträge entfernt. Sicherung: {bdir}")
    job.line("Erfolgreich abgeschlossen." if ok else "Nicht erfolgreich – siehe Protokoll.")
    if not ok:
        job.status = "error"
    return {"ok": ok}
