#!/usr/bin/python3
"""Cleana Root-Helfer – läuft über pkexec mit Admin-Rechten.

Nimmt ausschließlich die hier fest hinterlegten Aktionen an. Aufruf:
    pkexec /usr/bin/python3 root_helper.py '<json-liste>' <uid>
"""
import json
import os
import pwd
import re
import shutil
import subprocess
import sys
import tarfile
import time

ENV = {"PATH": "/usr/sbin:/usr/bin:/sbin:/bin", "LC_ALL": "C.UTF-8", "DEBIAN_FRONTEND": "noninteractive"}
PKG_RE = re.compile(r"^[a-z0-9][a-z0-9+.\-]*(:[a-z0-9]+)?$")
FLATPAK_RE = re.compile(r"^[A-Za-z0-9_.\-]+$")
DEV_RE = re.compile(r"^/dev/(sd[a-z]+|nvme\d+n\d+|hd[a-z]+|vd[a-z]+|mmcblk\d+)$")

# Diese Pfade werden niemals gelöscht (auch nicht ihre Eltern)
PROTECTED = {"/", "/bin", "/boot", "/dev", "/etc", "/home", "/lib", "/lib32", "/lib64", "/libx32", "/media", "/mnt",
             "/opt", "/proc", "/root", "/run", "/sbin", "/srv", "/sys", "/tmp", "/usr", "/var", "/usr/bin",
             "/usr/lib", "/usr/lib64", "/usr/local", "/usr/local/bin", "/usr/local/lib", "/usr/local/share",
             "/usr/share", "/usr/sbin", "/usr/include", "/usr/share/applications", "/usr/share/icons",
             "/usr/share/doc", "/usr/share/man", "/var/lib", "/var/log", "/var/cache", "/etc/systemd",
             "/etc/apt", "/var/lib/dpkg", "/var/lib/apt", "/usr/share/fonts", "/usr/share/pixmaps",
             "/etc/xdg", "/etc/xdg/autostart", "/usr/lib/x86_64-linux-gnu", "/etc/default", "/etc/init.d"}
PROTECTED_PREFIXES = ("/proc/", "/sys/", "/dev/", "/boot/", "/var/lib/dpkg/", "/var/lib/apt/", "/etc/apt/",
                      "/usr/lib/modules/", "/lib/modules/", "/etc/pam.d/", "/etc/sudoers", "/etc/shadow",
                      "/etc/passwd", "/etc/group", "/etc/fstab", "/run/")


def out(msg):
    print(msg, flush=True)


def sh(cmd, timeout=3600):
    out("$ " + " ".join(cmd))
    try:
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, env=ENV)
        for line in p.stdout:
            out("  " + line.rstrip())
        p.wait(timeout=timeout)
        out(f"  → Ergebnis: {'OK' if p.returncode == 0 else 'Fehlercode ' + str(p.returncode)}")
        return p.returncode
    except FileNotFoundError:
        out(f"  → {cmd[0]} ist nicht installiert")
        return 127


def pkgs(a):
    lst = [p for p in a.get("pkgs", []) if isinstance(p, str) and PKG_RE.match(p)]
    if len(lst) != len(a.get("pkgs", [])):
        out("Ungültige Paketnamen wurden verworfen.")
    return lst


def home_path_allowed(p, home):
    """Im Benutzerordner nur Programm-Bereiche zulassen, nie persönliche Dateien."""
    rel = os.path.relpath(p, home)
    if rel.startswith("..") or rel == ".":
        return True  # nicht im Benutzerordner – andere Regeln greifen
    first = rel.split(os.sep)[0]
    if rel in (".config", ".local", ".local/share", ".local/bin", ".local/state", ".local/lib", ".cache", ".var",
               ".var/app", "Applications", "bin", "snap") or first in (".ssh", ".gnupg", ".pki", ".password-store"):
        return False
    if first.startswith(".") or first in ("Applications", "bin", "snap"):
        return True
    return os.path.isfile(p) and p.endswith((".AppImage", ".desktop"))


def safe_path(p, home):
    if not isinstance(p, str) or not p.startswith("/") or "\x00" in p:
        return None
    rp = os.path.normpath(p)
    if rp in PROTECTED or rp == home or rp.rstrip("/") == "/home":
        return None
    if any(rp.startswith(x) or rp == x.rstrip("/") for x in PROTECTED_PREFIXES):
        return None
    if rp.count("/") < 2:
        return None
    # direkte Benutzerordner (Dokumente, Bilder …) nie löschen
    if not home_path_allowed(rp, home):
        return None
    return rp


def delete_paths(a, home, user):
    paths = []
    for p in a.get("paths", []):
        sp = safe_path(p, home)
        if sp and (os.path.lexists(sp)):
            paths.append(sp)
        elif not sp:
            out(f"  Geschützt, übersprungen: {p}")
    if not paths:
        out("Keine löschbaren Pfade.")
        return
    backup = a.get("backup")
    if backup:
        bdir = os.path.join(home, ".local/share/cleana/backups")
        os.makedirs(bdir, exist_ok=True)
        name = os.path.join(bdir, f"{re.sub(r'[^A-Za-z0-9_.-]', '_', a.get('label', 'sicherung'))}-{time.strftime('%Y%m%d-%H%M%S')}.tar.gz")
        out(f"Sichere {len(paths)} Einträge nach {name} …")
        try:
            with tarfile.open(name, "w:gz") as tar:
                for p in paths:
                    try:
                        tar.add(p, recursive=True)
                    except Exception as ex:
                        out(f"  Sicherung übersprungen {p}: {ex}")
            os.chown(name, user.pw_uid, user.pw_gid)
            os.chown(bdir, user.pw_uid, user.pw_gid)
        except Exception as ex:
            out(f"Sicherung fehlgeschlagen ({ex}) – breche Löschen ab.")
            return
    removed = 0
    # tiefste Pfade zuerst
    for p in sorted(paths, key=lambda x: -x.count("/")):
        try:
            if os.path.isdir(p) and not os.path.islink(p):
                shutil.rmtree(p)
            else:
                os.remove(p)
            removed += 1
        except FileNotFoundError:
            pass
        except Exception as ex:
            out(f"  Konnte nicht löschen {p}: {ex}")
    out(f"{removed} Einträge entfernt.")


def remove_dirs_older(base, days):
    cutoff = time.time() - days * 86400
    n = 0
    for root, dirs, files in os.walk(base, topdown=False):
        for f in files:
            fp = os.path.join(root, f)
            try:
                if os.lstat(fp).st_mtime < cutoff:
                    os.remove(fp)
                    n += 1
            except Exception:
                pass
        for d in dirs:
            try:
                os.rmdir(os.path.join(root, d))
            except Exception:
                pass
    out(f"  {n} alte Dateien in {base} entfernt.")


def main():
    actions = json.loads(sys.argv[1])
    uid = int(sys.argv[2])
    user = pwd.getpwuid(uid)
    home = user.pw_dir
    total = len(actions)
    for i, a in enumerate(actions, 1):
        act = a.get("a")
        out(f"### [{i}/{total}] {a.get('title', act)}")
        if act == "apt_clean":
            sh(["apt-get", "clean"])
        elif act == "apt_autoremove":
            sh(["apt-get", "-y", "autoremove", "--purge"])
        elif act == "apt_update":
            sh(["apt-get", "update"])
        elif act == "apt_upgrade":
            sh(["apt-get", "-y", "-o", "Dpkg::Options::=--force-confold", "full-upgrade"])
        elif act == "apt_fix":
            sh(["apt-get", "-y", "--fix-broken", "install"])
            sh(["apt-get", "-y", "--fix-missing", "install"])
        elif act == "dpkg_configure":
            sh(["dpkg", "--configure", "-a"])
        elif act == "apt_locks":
            for f in ("/var/lib/dpkg/lock", "/var/lib/dpkg/lock-frontend", "/var/lib/apt/lists/lock", "/var/cache/apt/archives/lock"):
                busy = subprocess.run(["fuser", f], capture_output=True).returncode == 0
                if busy:
                    out(f"  {f} wird gerade benutzt – nicht entfernt (läuft eine Installation?)")
                elif os.path.exists(f):
                    os.remove(f)
                    out(f"  verwaiste Sperre entfernt: {f}")
            sh(["dpkg", "--configure", "-a"])
        elif act == "purge_rc":
            lst = pkgs(a)
            if lst:
                sh(["dpkg", "--purge"] + lst)
        elif act == "apt_purge":
            lst = pkgs(a)
            if lst:
                sh(["apt-get", "-y", "purge"] + lst)
                sh(["apt-get", "-y", "autoremove", "--purge"])
        elif act == "apt_install":
            lst = pkgs(a)
            if lst:
                sh(["apt-get", "-y", "install"] + lst)
        elif act == "apt_install_deb":
            path = a.get("path", "")
            if isinstance(path, str) and path.endswith(".deb") and os.path.isfile(path) and path.startswith("/"):
                sh(["apt-get", "-y", "install", os.path.realpath(path)])
            else:
                out("Ungültige .deb-Datei")
        elif act == "flatpak_uninstall":
            ref = a.get("ref", "")
            if FLATPAK_RE.match(ref):
                sh(["flatpak", "uninstall", "-y", "--system", "--delete-data", ref])
        elif act == "flatpak_update":
            sh(["flatpak", "update", "-y", "--system"])
        elif act == "flatpak_unused":
            sh(["flatpak", "uninstall", "-y", "--unused", "--system"])
        elif act == "journal_vacuum":
            sh(["journalctl", "--vacuum-size=" + str(int(a.get("mb", 200))) + "M"])
            sh(["journalctl", "--vacuum-time=" + str(int(a.get("days", 14))) + "d"])
        elif act == "old_logs":
            n = 0
            for root, _, files in os.walk("/var/log"):
                for f in files:
                    if re.search(r"\.(\d+|gz|old|xz)$", f):
                        try:
                            os.remove(os.path.join(root, f))
                            n += 1
                        except Exception:
                            pass
            out(f"  {n} alte Protokolldateien entfernt.")
        elif act == "coredumps":
            for d in ("/var/lib/systemd/coredump", "/var/crash"):
                if os.path.isdir(d):
                    remove_dirs_older(d, 0)
        elif act == "var_tmp":
            remove_dirs_older("/var/tmp", 7)
        elif act == "delete_paths":
            delete_paths(a, home, user)
        elif act == "restart_network":
            sh(["systemctl", "restart", "NetworkManager"])
        elif act == "flush_dns":
            sh(["resolvectl", "flush-caches"])
            sh(["systemctl", "restart", "systemd-resolved"])
        elif act == "reset_failed":
            sh(["systemctl", "reset-failed"])
        elif act == "restart_unit":
            unit = a.get("unit", "")
            if re.match(r"^[A-Za-z0-9@_.\-]+\.service$", unit):
                sh(["systemctl", "restart", unit])
        elif act in ("disable_unit", "enable_unit"):
            unit = a.get("unit", "")
            if re.match(r"^[A-Za-z0-9@_.\-]+\.(service|socket|timer)$", unit):
                if act == "disable_unit":
                    sh(["systemctl", "disable", "--now", unit])
                else:
                    sh(["systemctl", "enable", "--now", unit])
            else:
                out("Ungültiger Dienstname")
        elif act == "timeshift_create":
            comment = re.sub(r"[^A-Za-z0-9ÄÖÜäöüß _.,:()\-]", "", str(a.get("comment", "Cleana")))[:80] or "Cleana"
            sh(["timeshift", "--create", "--comments", comment, "--tags", "O", "--scripted"], timeout=7200)
        elif act == "fstrim":
            sh(["fstrim", "-av"])
        elif act == "enable_fstrim":
            sh(["systemctl", "enable", "--now", "fstrim.timer"])
        elif act == "time_sync":
            sh(["timedatectl", "set-ntp", "true"])
            sh(["systemctl", "restart", "systemd-timesyncd"])
        elif act == "update_initramfs":
            sh(["update-initramfs", "-u"])
        elif act == "update_grub":
            sh(["update-grub"])
        elif act == "fix_home_owner":
            # nur Dateien in versteckten Konfigurationsordnern, die root gehören
            n = 0
            for sub in (".config", ".local", ".cache"):
                base = os.path.join(home, sub)
                for root, dirs, files in os.walk(base):
                    for nme in dirs + files:
                        fp = os.path.join(root, nme)
                        try:
                            st = os.lstat(fp)
                            if st.st_uid == 0:
                                os.lchown(fp, user.pw_uid, user.pw_gid)
                                n += 1
                        except Exception:
                            pass
            out(f"  {n} Dateien zurück an {user.pw_name} übergeben.")
        elif act == "ufw_enable":
            sh(["ufw", "--force", "enable"])
        elif act == "smart":
            res = {}
            for dev in a.get("devs", []):
                if not DEV_RE.match(dev):
                    continue
                p = subprocess.run(["smartctl", "-a", "-j", dev], capture_output=True, text=True, env=ENV, timeout=60)
                res[dev] = p.stdout
                out(f"  {dev} gelesen")
            print("@@SMART@@" + json.dumps(res), flush=True)
        else:
            out(f"Unbekannte Aktion verweigert: {act}")
    out("### Fertig")


if __name__ == "__main__":
    if os.geteuid() != 0:
        print("Muss über pkexec laufen.")
        sys.exit(2)
    main()
