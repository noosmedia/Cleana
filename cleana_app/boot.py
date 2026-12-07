"""Systemstart beschleunigen: Vorschläge mit Begründung."""
import glob
import os
import re
import shutil

from . import settings
from .util import run

KNOWN = {
    "NetworkManager-wait-online.service": ("Wartet beim Start, bis das Netzwerk steht. Auf Desktop-PCs meist unnötig.", "sicher"),
    "ModemManager.service": ("Verwaltet Mobilfunk-Modems (UMTS/LTE-Sticks).", "sicher, wenn kein Modem genutzt wird"),
    "bluetooth.service": ("Bluetooth-Dienst.", "sicher, wenn kein Bluetooth genutzt wird"),
    "cups-browsed.service": ("Sucht im Netz automatisch nach Druckern.", "sicher – Drucker lassen sich weiter manuell einrichten"),
    "docker.service": ("Docker-Dienst. Startet über docker.socket automatisch, sobald Docker benutzt wird.", "sicher – startet bei Bedarf"),
    "containerd.service": ("Container-Laufzeit für Docker.", "sicher, wenn Docker bei Bedarf startet"),
    "clamav-daemon.service": ("Virenscanner-Dienst, hält die Signaturen dauerhaft im Arbeitsspeicher (oft über 1 GB).", "sicher, wenn kein Echtzeit-Scan nötig ist"),
    "clamav-freshclam.service": ("Lädt Viren-Signaturen nach.", "nur zusammen mit dem Virenscanner"),
    "plymouth-quit-wait.service": ("Wartet auf das Ende des Startbildschirms.", "nicht empfohlen – kann die Anmeldung stören"),
    "apt-daily.service": ("Lädt Paketlisten im Hintergrund.", "nicht nötig abzuschalten – läuft zeitversetzt"),
    "snapd.service": ("Snap-Paketdienst.", "sicher, wenn keine Snaps genutzt werden"),
    "lvm2-monitor.service": ("Überwacht LVM-Datenträger.", "sicher, wenn kein LVM genutzt wird"),
}
NOT_RECOMMENDED = {"plymouth-quit-wait.service", "apt-daily.service"}


def _secs(t):
    s = 0.0
    for num, unit in re.findall(r"([\d.]+)(min|ms|s)", t):
        n = float(num)
        s += n * 60 if unit == "min" else n / 1000 if unit == "ms" else n
    return s


def suggestions():
    rc, out, _ = run(["systemd-analyze", "blame", "--no-pager"], timeout=20)
    blame = {}
    for line in out.splitlines():
        p = line.strip().split(None, 1)
        if len(p) == 2:
            blame[p[1]] = _secs(p[0])
    rc, out, _ = run(["systemd-analyze"], timeout=10)
    boot_line = out.strip().splitlines()[0] if out.strip() else ""
    m = re.search(r"=\s*(.+)$", boot_line)
    total = _secs(m.group(1)) if m else None
    has_bt = bool(glob.glob("/sys/class/bluetooth/*"))
    rc, out, _ = run(["lpstat", "-p"], timeout=5)
    has_printer = bool(out.strip())
    has_modem = False
    if shutil.which("mmcli"):
        rc, out, _ = run(["mmcli", "-L"], timeout=5)
        has_modem = "/Modem/" in out
    rc, out, _ = run(["lvs", "--noheadings"], timeout=5)
    has_lvm = bool(out.strip())
    rc, out, _ = run(["systemctl", "list-unit-files", "--type=service", "--no-legend", "--plain"], timeout=10)
    states = {}
    for line in out.splitlines():
        p = line.split()
        if len(p) >= 2:
            states[p[0]] = p[1]
    disabled_by_us = set(settings.get().get("bootDisabled", []))
    items = []
    for unit, (desc, safety) in KNOWN.items():
        if unit not in states and unit not in disabled_by_us:
            continue
        state = states.get(unit, "?")
        reason = None
        if unit == "bluetooth.service" and not has_bt:
            reason = "Kein Bluetooth-Adapter gefunden."
        elif unit == "ModemManager.service" and not has_modem:
            reason = "Kein Modem angeschlossen."
        elif unit == "cups-browsed.service":
            reason = None if has_printer else "Kein Drucker eingerichtet."
        elif unit == "lvm2-monitor.service" and not has_lvm:
            reason = "Kein LVM in Benutzung."
        elif unit == "NetworkManager-wait-online.service":
            reason = f"Kostet beim Start {blame.get(unit, 0):.1f} s." if blame.get(unit) else None
        elif unit in ("docker.service", "containerd.service", "clamav-daemon.service") and blame.get(unit, 0) > 1:
            reason = f"Kostet beim Start {blame.get(unit):.1f} s."
        recommended = bool(reason) and unit not in NOT_RECOMMENDED and state == "enabled"
        items.append({"unit": unit, "desc": desc, "safety": safety, "state": state, "time": blame.get(unit),
                      "reason": reason, "recommended": recommended, "byCleana": unit in disabled_by_us})
    items.sort(key=lambda i: (not i["recommended"], -(i["time"] or 0)))
    slow = [{"unit": u, "time": t} for u, t in sorted(blame.items(), key=lambda kv: -kv[1])[:12]]
    saving = sum(i["time"] or 0 for i in items if i["recommended"])
    return {"items": items, "slow": slow, "total": total, "bootLine": boot_line, "possibleSaving": saving}
