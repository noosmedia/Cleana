"""Sicherheits-Check als Ampel."""
import glob
import json
import os
import re
import shutil

import psutil

from .util import IS_LINUX, IS_WIN, read_file, run


def _item(id_, title, status, detail, fix=None, fix_label=None, page=None):
    return {"id": id_, "title": title, "status": status, "detail": detail, "fix": fix, "fixLabel": fix_label, "page": page}


def _ports(fw_on):
    """Programme, die auf Verbindungen von außen lauschen."""
    open_ports = {}
    try:
        for c in psutil.net_connections(kind="inet"):
            if c.status != "LISTEN" or not c.laddr:
                continue
            ip = c.laddr.ip
            if ip.startswith("127.") or ip == "::1":
                continue
            name = None
            if c.pid:
                try:
                    name = psutil.Process(c.pid).name()
                except Exception:
                    pass
            open_ports.setdefault(c.laddr.port, set()).add(name or "Systemdienst")
    except Exception:
        pass
    plist = [f"{p} ({', '.join(sorted(n))})" for p, n in sorted(open_ports.items())]
    return _item("ports", "Von außen erreichbare Ports", "ok" if not plist else ("info" if fw_on else "warn"),
                 "Keine Programme lauschen auf Verbindungen von außen." if not plist else
                 f"{len(plist)} offen: {', '.join(plist[:10])}{' …' if len(plist) > 10 else ''}" +
                 (" – die Firewall filtert sie." if fw_on else " – ohne Firewall sind sie im Netz erreichbar."),
                 page="network", fix_label="Ports ansehen")


def _powershell(cmd):
    rc, out, _ = run(["powershell", "-NoProfile", "-NonInteractive", "-Command", cmd], timeout=30)
    return out.strip() if rc == 0 else ""


def _check_other():
    """Prüfpunkte für Windows und macOS."""
    items = []
    if IS_WIN:
        prof = _powershell("(Get-NetFirewallProfile | ForEach-Object { $_.Enabled }) -join ','")
        states = [x for x in prof.split(",") if x]
        on = bool(states) and all(x == "True" for x in states)
        if states:
            items.append(_item("firewall", "Firewall", "ok" if on else "crit",
                               "Die Windows-Firewall ist für alle Netzwerkprofile eingeschaltet." if on else
                               "Die Windows-Firewall ist für mindestens ein Netzwerkprofil ausgeschaltet."))
        else:
            items.append(_item("firewall", "Firewall", "info", "Der Zustand der Windows-Firewall ließ sich nicht abfragen."))
        av = _powershell("(Get-MpComputerStatus).RealTimeProtectionEnabled")
        if av in ("True", "False"):
            items.append(_item("antivirus", "Virenschutz (Microsoft Defender)", "ok" if av == "True" else "warn",
                               "Der Echtzeitschutz ist eingeschaltet." if av == "True" else
                               "Der Echtzeitschutz von Microsoft Defender ist aus (oder ein anderes Virenschutzprogramm ist aktiv)."))
    else:
        rc, out, _ = run(["/usr/libexec/ApplicationFirewall/socketfilterfw", "--getglobalstate"], timeout=10)
        on = "enabled" in out.lower()
        if out.strip():
            items.append(_item("firewall", "Firewall", "ok" if on else "warn",
                               "Die macOS-Firewall ist eingeschaltet." if on else
                               "Die macOS-Firewall ist aus (Systemeinstellungen → Netzwerk → Firewall)."))
        rc, out, _ = run(["fdesetup", "status"], timeout=10)
        if out.strip():
            fv = "is on" in out.lower()
            items.append(_item("crypt", "Festplattenverschlüsselung (FileVault)", "ok" if fv else "info",
                               "FileVault verschlüsselt das Startlaufwerk." if fv else "FileVault ist aus."))
    items.append(_ports(on))
    return items


def _finish(items):
    order = {"crit": 0, "warn": 1, "info": 2, "ok": 3}
    items.sort(key=lambda i: order[i["status"]])
    counts = {k: sum(1 for i in items if i["status"] == k) for k in order}
    score = max(0, 100 - counts["crit"] * 25 - counts["warn"] * 10)
    return {"items": items, "counts": counts, "score": score}


def check():
    if not IS_LINUX:
        return _finish(_check_other())
    items = []
    # Firewall
    ufw = read_file("/etc/ufw/ufw.conf")
    if shutil.which("ufw"):
        on = "ENABLED=yes" in ufw
        items.append(_item("firewall", "Firewall", "ok" if on else "crit",
                           "Die Firewall (ufw) ist eingeschaltet." if on else "Die Firewall ist ausgeschaltet – eingehende Verbindungen werden nicht gefiltert.",
                           None if on else "ufw_enable", "Einschalten"))
    else:
        items.append(_item("firewall", "Firewall", "warn", "ufw ist nicht installiert."))
    # Automatische Updates (Linux Mint)
    rc, out, _ = run(["systemctl", "is-enabled", "mintupdate-automation-upgrade.timer"], timeout=5)
    st = out.strip()
    if st:
        on = st == "enabled"
        items.append(_item("autoupdate", "Automatische Updates", "ok" if on else "warn",
                           "Updates werden automatisch installiert." if on else
                           "Automatische Updates sind aus. Einschalten in der Aktualisierungsverwaltung → Bearbeiten → Einstellungen → Automatisierung.",
                           None if on else "open_mintupdate", "Aktualisierungsverwaltung öffnen"))
    # Sicherheitsupdates
    rc, out, _ = run(["apt", "list", "--upgradable"], timeout=30)
    sec = [l.split("/")[0] for l in out.splitlines() if "-security" in l]
    items.append(_item("secupdates", "Sicherheitsupdates", "ok" if not sec else "crit",
                       "Keine Sicherheitsupdates offen." if not sec else f"{len(sec)} Sicherheitsupdates warten: {', '.join(sec[:6])}{' …' if len(sec) > 6 else ''}",
                       page=None if not sec else "repair", fix_label="Updates installieren"))
    # Neustart
    if os.path.exists("/var/run/reboot-required"):
        items.append(_item("reboot", "Neustart ausstehend", "warn", "Installierte Updates (z. B. Kernel) wirken erst nach einem Neustart."))
    items.append(_ports("ENABLED=yes" in ufw))
    # SSH-Server
    rc, out, _ = run(["systemctl", "is-active", "ssh"], timeout=5)
    if out.strip() == "active":
        cfg = read_file("/etc/ssh/sshd_config")
        for f in glob.glob("/etc/ssh/sshd_config.d/*.conf"):
            cfg += "\n" + read_file(f)
        pw = not re.search(r"^\s*PasswordAuthentication\s+no", cfg, re.M | re.I)
        root = re.search(r"^\s*PermitRootLogin\s+yes", cfg, re.M | re.I)
        status = "crit" if root else ("warn" if pw else "ok")
        items.append(_item("ssh", "SSH-Fernzugang", status,
                           "SSH-Server läuft. " + ("Anmeldung als root ist erlaubt! " if root else "") +
                           ("Passwort-Anmeldung ist erlaubt – Schlüssel sind sicherer." if pw else "Nur Schlüssel-Anmeldung.")))
    else:
        items.append(_item("ssh", "SSH-Fernzugang", "ok", "Kein SSH-Server aktiv."))
    # Bildschirmsperre
    rc, out, _ = run(["gsettings", "get", "org.cinnamon.desktop.screensaver", "lock-enabled"], timeout=5)
    if out.strip() in ("true", "false"):
        on = out.strip() == "true"
        items.append(_item("lock", "Bildschirmsperre", "ok" if on else "warn",
                           "Der Bildschirm wird beim Bildschirmschoner gesperrt." if on else "Der Bildschirm sperrt sich nicht automatisch.",
                           None if on else "lock_enable", "Einschalten"))
    # Automatische Anmeldung
    auto = False
    for f in ["/etc/lightdm/lightdm.conf"] + glob.glob("/etc/lightdm/lightdm.conf.d/*.conf"):
        if re.search(r"^\s*autologin-user\s*=\s*\S+", read_file(f), re.M):
            auto = True
    items.append(_item("autologin", "Automatische Anmeldung", "warn" if auto else "ok",
                       "Der PC meldet sich ohne Passwort an – jeder mit Zugang zum Gerät ist sofort angemeldet." if auto else "Anmeldung erfordert ein Passwort."))
    # Verschlüsselung
    rc, out, _ = run(["lsblk", "-rno", "TYPE"], timeout=5)
    crypt = "crypt" in out.split()
    items.append(_item("crypt", "Festplattenverschlüsselung", "ok" if crypt else "info",
                       "Mindestens ein Laufwerk ist verschlüsselt." if crypt else "Kein verschlüsseltes Laufwerk. Bei Desktop-PCs üblich; bei Laptops empfohlen (nur bei Neuinstallation einfach einzurichten)."))
    # Secure Boot
    rc, out, err = run(["mokutil", "--sb-state"], timeout=5)
    txt = (out + err).strip()
    if txt:
        on = "enabled" in txt.lower() and "disabled" not in txt.lower()
        items.append(_item("secureboot", "Secure Boot", "ok" if on else "info",
                           "Secure Boot ist aktiv." if on else "Secure Boot ist aus (bei NVIDIA-Treibern unter Linux häufig so gewollt)."))
    # Timeshift
    ts = None
    try:
        ts = json.loads(read_file("/etc/timeshift/timeshift.json") or "{}")
    except Exception:
        pass
    if shutil.which("timeshift"):
        ok = bool(ts and ts.get("backup_device_uuid") and any(ts.get(k) == "true" for k in ("schedule_daily", "schedule_weekly", "schedule_monthly", "schedule_hourly", "schedule_boot")))
        items.append(_item("timeshift", "Systemsicherung (Timeshift)", "ok" if ok else "warn",
                           "Timeshift sichert das System regelmäßig." if ok else "Timeshift ist nicht (zeitgesteuert) eingerichtet – bei Problemen gibt es keinen Wiederherstellungspunkt.",
                           None if ok else "open_timeshift", "Timeshift öffnen"))
    return _finish(items)
