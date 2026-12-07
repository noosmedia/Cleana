"""Programme: Liste, Installationsüberwachung, restlose Deinstallation, Rückstände."""
import array
import bisect
import glob
import hashlib
import json
import os
import re
import shutil
import tarfile
import time
import uuid

from .util import DATA_DIR, HOME, dir_size, read_file, run, run_root, which

TRACK_DIR = DATA_DIR / "tracks"
TRACK_DIR.mkdir(parents=True, exist_ok=True)
BACKUP_DIR = DATA_DIR / "backups"

H = str(HOME)
SYSTEM_ROOTS = ["/usr", "/etc", "/opt", "/var/lib", "/var/opt", "/srv"]


def _desktop_dir():
    rc, out, _ = run(["xdg-user-dir", "DESKTOP"], timeout=3)
    return out.strip() or f"{H}/Desktop"


# Störgeräusche, die nichts mit einer Installation zu tun haben
NOISE = (
    f"{H}/.cache/google-chrome", f"{H}/.config/google-chrome", f"{H}/.cache/chromium", f"{H}/.config/chromium",
    f"{H}/.cache/mozilla", f"{H}/.mozilla", f"{H}/.cache/BraveSoftware", f"{H}/.config/BraveSoftware",
    f"{H}/.local/share/cleana", f"{H}/.local/share/Trash", f"{H}/.t3", f"{H}/.claude", f"{H}/.cache/thumbnails",
    f"{H}/.local/share/recently-used.xbel", f"{H}/.xsession-errors", f"{H}/.config/pulse", f"{H}/.local/state/wireplumber",
    f"{H}/.cache/fontconfig", f"{H}/.config/dconf", f"{H}/.cache/mesa_shader_cache", f"{H}/.cache/nvidia",
    f"{H}/.local/share/gvfs-metadata", f"{H}/.cache/tracker3", f"{H}/.bash_history", f"{H}/.python_history",
    f"{H}/.lesshst", f"{H}/.viminfo", f"{H}/.wget-hsts", f"{H}/.cache/cinnamon", f"{H}/.cache/gstreamer-1.0",
    f"{H}/.config/Code/Cache", f"{H}/.config/Code/CachedData", f"{H}/.cache/claude", f"{H}/.cache/ms-playwright",
    "/var/lib/systemd/timers", "/var/lib/NetworkManager", "/var/lib/upower", "/var/lib/sudo", "/var/lib/logrotate",
    "/var/lib/apt/lists", "/var/lib/dhcp", "/var/lib/systemd/coredump", "/var/lib/fwupd", "/var/lib/snapd",
    "/var/lib/docker", "/var/lib/containerd", "/var/lib/flatpak/repo", "/etc/ld.so.cache", "/var/lib/command-not-found",
    "/var/lib/PackageKit", "/var/lib/mlocate", "/var/lib/plocate", "/var/lib/ubuntu-advantage",
    "/var/lib/systemd/random-seed", "/etc/resolv.conf",
)


def _home_roots():
    roots = [f"{H}/.config", f"{H}/.local", f"{H}/.var", f"{H}/.cache", f"{H}/Applications", f"{H}/bin",
             f"{H}/snap", _desktop_dir()]
    try:
        for e in os.scandir(H):
            if e.name.startswith(".") and e.name not in (".config", ".local", ".var", ".cache", ".t3", ".claude"):
                roots.append(e.path)
    except OSError:
        pass
    return roots


def _h(s):
    return int.from_bytes(hashlib.blake2b(s.encode("utf-8", "surrogateescape"), digest_size=8).digest(), "little", signed=True)


def _noise(p):
    return any(p == n or p.startswith(n + "/") for n in NOISE)


def _walk(roots, on_entry, on_progress=None):
    """Durchläuft alle Wurzeln; on_entry(path, is_dir, st) → False = nicht absteigen."""
    stack = [r for r in roots if os.path.lexists(r)][::-1]
    n = 0
    while stack:
        p = stack.pop()
        if _noise(p):
            continue
        try:
            st = os.lstat(p)
        except OSError:
            continue
        is_dir = os.path.isdir(p) and not os.path.islink(p)
        descend = on_entry(p, is_dir, st)
        n += 1
        if on_progress and n % 20000 == 0:
            on_progress(n)
        if is_dir and descend is not False:
            try:
                with os.scandir(p) as it:
                    for e in it:
                        stack.append(e.path)
            except OSError:
                pass
    return n


def _pkg_list():
    rc, out, _ = run(["dpkg-query", "-W", "-f=${db:Status-Abbrev}\t${Package}\t${Version}\n"], timeout=30)
    return {l.split("\t")[1]: l.split("\t")[2] for l in out.splitlines() if l.startswith("ii") and l.count("\t") == 2}


def _flatpak_list():
    if not which("flatpak"):
        return {}
    rc, out, _ = run(["flatpak", "list", "--columns=application,installation,version"], timeout=20)
    res = {}
    for line in out.splitlines():
        p = line.split("\t")
        if p and p[0]:
            res[p[0]] = p[1] if len(p) > 1 else ""
    return res


def _units():
    rc, out, _ = run(["systemctl", "list-unit-files", "--no-legend", "--plain"], timeout=15)
    rc2, out2, _ = run(["systemctl", "--user", "list-unit-files", "--no-legend", "--plain"], timeout=15)
    return sorted({l.split()[0] for l in (out + out2).splitlines() if l.strip()})


# ---------------------------------------------------------------- Überwachung

def tracks():
    items = []
    for d in sorted(TRACK_DIR.iterdir(), reverse=True):
        meta = d / "meta.json"
        if meta.exists():
            try:
                m = json.loads(meta.read_text())
                items.append(m)
            except Exception:
                pass
    items.sort(key=lambda m: -m.get("started", 0))
    return items


def track_detail(tid):
    d = TRACK_DIR / re.sub(r"[^a-f0-9]", "", tid)
    try:
        meta = json.loads((d / "meta.json").read_text())
    except Exception:
        return None
    res = d / "result.json"
    if res.exists():
        meta["result"] = json.loads(res.read_text())
        # Aktuellen Zustand prüfen: was existiert noch?
        for f in meta["result"].get("added", []):
            f["exists"] = os.path.lexists(f["path"])
        installed = _pkg_list()
        meta["result"]["packagesInstalled"] = [p for p in meta["result"].get("packages", []) if p in installed]
        fl = _flatpak_list()
        meta["result"]["flatpaksInstalled"] = [p for p in meta["result"].get("flatpaks", []) if p in fl]
    return meta


def _save_meta(d, meta):
    (d / "meta.json").write_text(json.dumps(meta, ensure_ascii=False, indent=1))


def track_start(job, name):
    """Schnappschuss vor der Installation."""
    tid = uuid.uuid4().hex[:10]
    d = TRACK_DIR / tid
    d.mkdir(parents=True)
    meta = {"id": tid, "name": name or "Unbenannte Installation", "state": "snapshot", "started": time.time()}
    _save_meta(d, meta)
    job.line("Erstelle Schnappschuss des Systems (dauert etwa 1 Minute) …")
    paths = array.array("q")
    full = array.array("q")

    def entry(p, is_dir, st):
        paths.append(_h(p))
        if not is_dir:
            full.append(_h(f"{p}\0{st.st_size}\0{int(st.st_mtime)}"))
        return True

    est = 2_600_000

    def prog(n):
        job.progress = min(0.95, n / est)
        job.result = {"scanned": n}

    n = _walk(SYSTEM_ROOTS + _home_roots(), entry, prog)
    job.line(f"{n:,} Einträge erfasst.".replace(",", "."))
    p2 = array.array("q", sorted(paths))
    f2 = array.array("q", sorted(full))
    with open(d / "paths.bin", "wb") as f:
        p2.tofile(f)
    with open(d / "full.bin", "wb") as f:
        f2.tofile(f)
    (d / "state.json").write_text(json.dumps({"packages": _pkg_list(), "flatpaks": _flatpak_list(), "units": _units()}))
    meta.update({"state": "recording", "entries": n, "snapshotDone": time.time()})
    _save_meta(d, meta)
    job.line("Überwachung läuft. Installiere jetzt das Programm und klicke danach auf „Aufzeichnung beenden“.")
    job.result = {"id": tid}
    return job.result


def _contains(arr, v):
    i = bisect.bisect_left(arr, v)
    return i < len(arr) and arr[i] == v


def track_stop(job, tid):
    d = TRACK_DIR / re.sub(r"[^a-f0-9]", "", tid)
    meta = json.loads((d / "meta.json").read_text())
    job.line("Vergleiche System mit dem Schnappschuss …")
    paths = array.array("q")
    full = array.array("q")
    with open(d / "paths.bin", "rb") as f:
        paths.frombytes(f.read())
    with open(d / "full.bin", "rb") as f:
        full.frombytes(f.read())
    added, modified = [], []

    def entry(p, is_dir, st):
        if not _contains(paths, _h(p)):
            if is_dir:
                size, count = dir_size(p, 5)
                added.append({"path": p, "dir": True, "size": size, "count": count, "system": not p.startswith(H)})
                return False  # neuer Ordner – Inhalt ist automatisch neu
            added.append({"path": p, "dir": False, "size": st.st_size, "count": 1, "system": not p.startswith(H)})
            return True
        if not is_dir and not _contains(full, _h(f"{p}\0{st.st_size}\0{int(st.st_mtime)}")):
            if len(modified) < 3000:
                modified.append({"path": p, "size": st.st_size, "system": not p.startswith(H)})
        return True

    est = meta.get("entries", 2_600_000)

    def prog(n):
        job.progress = min(0.9, n / max(1, est))

    _walk(SYSTEM_ROOTS + _home_roots(), entry, prog)
    before = json.loads((d / "state.json").read_text())
    now_pk = _pkg_list()
    now_fp = _flatpak_list()
    now_units = _units()
    new_pk = sorted(set(now_pk) - set(before["packages"]))
    upd_pk = sorted(p for p in now_pk if p in before["packages"] and before["packages"][p] != now_pk[p])
    new_fp = sorted(set(now_fp) - set(before["flatpaks"]))
    new_units = sorted(set(now_units) - set(before["units"]))
    # Dateien, die zu neuen Paketen gehören, markieren (deinstalliert apt selbst sauber)
    owned = set()
    if new_pk:
        rc, out, _ = run(["dpkg", "-L"] + new_pk, timeout=60)
        owned = set(out.splitlines())
    for a in added:
        a["byPackage"] = a["path"] in owned
    added.sort(key=lambda a: (a["byPackage"], not a["system"], a["path"]))
    result = {"added": added, "modified": modified, "packages": new_pk, "upgraded": upd_pk, "flatpaks": new_fp,
              "units": new_units, "addedSize": sum(a["size"] for a in added)}
    (d / "result.json").write_text(json.dumps(result, ensure_ascii=False))
    for f in ("paths.bin", "full.bin"):
        try:
            (d / f).unlink()
        except OSError:
            pass
    meta.update({"state": "done", "stopped": time.time(), "addedCount": len(added), "modifiedCount": len(modified),
                 "packageCount": len(new_pk), "flatpakCount": len(new_fp), "addedSize": result["addedSize"]})
    _save_meta(d, meta)
    job.line(f"Fertig: {len(added)} neue Einträge, {len(modified)} geänderte Dateien, {len(new_pk)} neue Pakete, "
             f"{len(new_fp)} Flatpaks.")
    job.result = {"id": meta["id"]}
    return job.result


def track_delete(tid):
    d = TRACK_DIR / re.sub(r"[^a-f0-9]", "", tid)
    if d.exists() and d.parent == TRACK_DIR:
        shutil.rmtree(d)
        return True
    return False


def track_rename(tid, name):
    d = TRACK_DIR / re.sub(r"[^a-f0-9]", "", tid)
    meta = json.loads((d / "meta.json").read_text())
    meta["name"] = name[:120]
    _save_meta(d, meta)


def _backup_user(paths, label, job):
    paths = [p for p in paths if os.path.lexists(p)]
    if not paths:
        return None
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    name = BACKUP_DIR / f"{re.sub(r'[^A-Za-z0-9_.-]', '_', label)[:60]}-{time.strftime('%Y%m%d-%H%M%S')}.tar.gz"
    with tarfile.open(name, "w:gz") as tar:
        for p in paths:
            try:
                tar.add(p, recursive=True)
            except Exception as ex:
                job.line(f"  Sicherung übersprungen {p}: {ex}")
    job.line(f"Sicherung angelegt: {name}")
    return str(name)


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


def _delete_user(paths, job):
    n = 0
    for p in sorted(paths, key=lambda x: -x.count("/")):
        p = os.path.normpath(p)
        if not p.startswith(H + "/") or not home_path_allowed(p, H):
            job.line(f"  geschützt, übersprungen: {p}")
            continue
        try:
            if os.path.isdir(p) and not os.path.islink(p):
                shutil.rmtree(p)
            elif os.path.lexists(p):
                os.remove(p)
            n += 1
        except Exception as ex:
            job.line(f"  konnte nicht löschen {p}: {ex}")
    return n


def remove_everything(job, label, pkgs=(), flatpaks=(), paths=(), backup=True):
    """Pakete purgen, Flatpaks inkl. Daten entfernen, Dateien löschen (mit Sicherung)."""
    pkgs = [p for p in pkgs if re.match(r"^[a-z0-9][a-z0-9+.\-]*(:[a-z0-9]+)?$", p)]
    user_paths = [p for p in paths if p.startswith(H + "/")]
    sys_paths = [p for p in paths if not p.startswith(H + "/")]
    root_actions = []
    if pkgs:
        root_actions.append({"a": "apt_purge", "pkgs": pkgs, "title": "Pakete vollständig entfernen: " + ", ".join(pkgs)})
    user_fp = []
    for fp in flatpaks:
        rc, out, _ = run(["flatpak", "info", "--show-location", fp], timeout=10)
        if "/.local/share/flatpak" in out:
            user_fp.append(fp)
        else:
            root_actions.append({"a": "flatpak_uninstall", "ref": fp, "title": f"Flatpak entfernen: {fp}"})
    if sys_paths:
        root_actions.append({"a": "delete_paths", "paths": sys_paths, "backup": backup, "label": label,
                             "title": f"{len(sys_paths)} Systemdateien/-ordner entfernen"})
    if user_paths and backup:
        job.line("Sichere Benutzerdateien …")
        _backup_user(user_paths, label, job)
    job.progress = 0.2
    for fp in user_fp:
        rc, out, err = run(["flatpak", "uninstall", "-y", "--user", "--delete-data", fp], timeout=600)
        job.line((out or err).strip()[-800:])
    from . import settings as _st
    if root_actions and _st.get()["timeshift"].get("beforeRisky"):
        root_actions.insert(0, {"a": "timeshift_create", "comment": f"Cleana: vor Deinstallation {label}"[:80],
                                "title": "Timeshift-Wiederherstellungspunkt anlegen"})
    if root_actions:
        job.line("Admin-Freigabe wird angefordert …")
        rc = run_root(root_actions, on_line=job.line)
        if rc != 0:
            job.line("Admin-Teil wurde nicht vollständig ausgeführt.")
    job.progress = 0.8
    if user_paths:
        n = _delete_user(user_paths, job)
        job.line(f"{n} Einträge im Benutzerordner entfernt.")
    # Flatpak-Daten im Home
    for fp in flatpaks:
        d = f"{H}/.var/app/{fp}"
        if os.path.isdir(d):
            shutil.rmtree(d, ignore_errors=True)
            job.line(f"Flatpak-Daten entfernt: {d}")
    run(["update-desktop-database", f"{H}/.local/share/applications"], timeout=30)
    job.line("Deinstallation abgeschlossen.")
    return {"ok": True}


# ---------------------------------------------------------------- Programmliste

def _desktop_entries():
    entries = []
    dirs = ["/usr/share/applications", "/usr/local/share/applications", f"{H}/.local/share/applications",
            "/var/lib/flatpak/exports/share/applications", f"{H}/.local/share/flatpak/exports/share/applications"]
    for d in dirs:
        for f in glob.glob(f"{d}/*.desktop"):
            info = {}
            section = None
            for line in read_file(f).splitlines():
                if line.startswith("["):
                    section = line
                    continue
                if section != "[Desktop Entry]" or "=" not in line:
                    continue
                k, v = line.split("=", 1)
                info.setdefault(k, v)
            if info.get("NoDisplay", "").lower() == "true" or info.get("Type", "Application") != "Application":
                continue
            name = info.get("Name[de]") or info.get("Name") or os.path.basename(f)
            entries.append({"file": f, "name": name, "comment": info.get("Comment[de]") or info.get("Comment", ""),
                            "icon": info.get("Icon", ""), "exec": info.get("Exec", ""),
                            "categories": info.get("Categories", "")})
    return entries


def _factory_packages():
    """Pakete, die bei der Installation des Betriebssystems mitkamen."""
    import gzip
    try:
        with gzip.open("/var/log/installer/initial-status.gz", "rt", errors="replace") as f:
            return {l[9:].strip() for l in f if l.startswith("Package: ")}
    except Exception:
        return set()


def programs():
    """Programme mit Menüeintrag, zugeordnet zu Paket/Flatpak/manuell."""
    entries = _desktop_entries()
    files = [e["file"] for e in entries if e["file"].startswith("/usr/")]
    owner = {}
    if files:
        rc, out, _ = run(["dpkg", "-S"] + files, timeout=60)
        for line in out.splitlines():
            if ": " in line:
                pk, path = line.split(": ", 1)
                for p in path.split(", "):
                    owner[p.strip()] = pk.split(",")[0].split(":")[0]
    pk_names = sorted(set(owner.values()))
    sizes, versions = {}, {}
    if pk_names:
        rc, out, _ = run(["dpkg-query", "-W", "-f=${Package}\t${Installed-Size}\t${Version}\n"] + pk_names, timeout=30)
        for line in out.splitlines():
            p = line.split("\t")
            if len(p) == 3:
                sizes[p[0]] = int(p[1] or 0) * 1024
                versions[p[0]] = p[2]
    rc, out, _ = run(["apt-mark", "showmanual"], timeout=20)
    manual = set(out.split())
    factory = _factory_packages()
    progs = {}
    for e in entries:
        f = e["file"]
        if "/flatpak/" in f:
            ref = os.path.basename(f)[:-8]
            key = "flatpak:" + ref
            src, pkg = "Flatpak", ref
        elif f in owner:
            pkg = owner[f]
            key = "apt:" + pkg
            src = "APT"
        else:
            pkg = None
            key = "local:" + f
            src = "Manuell"
        if key in progs:
            continue
        progs[key] = {"key": key, "name": e["name"], "comment": e["comment"], "icon": e["icon"], "source": src,
                      "package": pkg, "desktop": f, "exec": e["exec"],
                      "size": sizes.get(pkg, 0) if src == "APT" else 0,
                      "version": versions.get(pkg, "") if src == "APT" else "",
                      "manual": pkg in manual if src == "APT" else True,
                      "system": src == "APT" and (pkg not in manual or pkg in factory)}
    # Flatpak-Größen
    if which("flatpak"):
        rc, out, _ = run(["flatpak", "list", "--app", "--columns=application,version,size,installation"], timeout=20)
        for line in out.splitlines():
            p = line.split("\t")
            k = "flatpak:" + p[0]
            if k in progs and len(p) >= 3:
                progs[k]["version"] = p[1]
                progs[k]["size"] = _parse_size(p[2])
    # AppImages
    for pat in (f"{H}/Applications/*.AppImage", f"{H}/Downloads/*.AppImage", f"{H}/.local/bin/*.AppImage",
                f"{H}/*.AppImage", f"{H}/Programme/*.AppImage", f"{_desktop_dir()}/*.AppImage", "/opt/*/*.AppImage"):
        for f in glob.glob(pat):
            k = "appimage:" + f
            progs[k] = {"key": k, "name": os.path.basename(f).replace(".AppImage", ""), "comment": f, "icon": "",
                        "source": "AppImage", "package": None, "desktop": None, "path": f, "exec": f,
                        "size": os.path.getsize(f), "version": "", "manual": True, "system": False}
    lst = sorted(progs.values(), key=lambda p: p["name"].lower())
    return lst


def _parse_size(s):
    m = re.match(r"([\d.,]+)\s*([kKMGT]?B)", s.replace("\xa0", " "))
    if not m:
        return 0
    v = float(m.group(1).replace(",", "."))
    return int(v * {"B": 1, "kB": 1e3, "KB": 1e3, "MB": 1e6, "GB": 1e9, "TB": 1e12}.get(m.group(2), 1))


def packages_all():
    rc, out, _ = run(["dpkg-query", "-W", "-f=${db:Status-Abbrev}\t${Package}\t${Installed-Size}\t${Version}\t${Section}\t${binary:Summary}\n"], timeout=30)
    rc2, out2, _ = run(["apt-mark", "showmanual"], timeout=20)
    manual = set(out2.split())
    factory = _factory_packages()
    items = []
    for line in out.splitlines():
        p = line.split("\t")
        if len(p) >= 6 and p[0].startswith("ii"):
            items.append({"name": p[1], "size": int(p[2] or 0) * 1024, "version": p[3], "section": p[4],
                          "summary": p[5], "manual": p[1] in manual and p[1] not in factory, "factory": p[1] in factory})
    items.sort(key=lambda x: -x["size"])
    return items


# ---------------------------------------------------------------- Deinstallations-Vorschau

def _norm(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


SEARCH_DIRS = [f"{H}/.config", f"{H}/.local/share", f"{H}/.cache", f"{H}/.local/state", f"{H}/.var/app"]
GENERIC = {"lib", "common", "data", "bin", "gtk", "qt", "gnome", "python", "python3", "core", "base", "utils",
           "tools", "plugin", "plugins", "x11", "desktop", "app", "config", "linux"}


def _name_variants(*names):
    v = set()
    for n in names:
        if not n:
            continue
        n = os.path.basename(n)
        n = re.sub(r"\.desktop$", "", n)
        v.add(_norm(n))
        parts = re.split(r"[.\-_ ]", n)
        if len(parts) > 1:
            last = _norm(parts[-1])
            if len(last) >= 4:
                v.add(last)
            first = _norm(parts[0])
            if len(first) >= 5:
                v.add(first)
        for suffix in ("desktop", "bin", "stable", "beta", "app", "gtk", "qt"):
            n2 = _norm(n)
            if n2.endswith(suffix) and len(n2) - len(suffix) >= 4:
                v.add(n2[: -len(suffix)])
    return {x for x in v if len(x) >= 4 and x not in GENERIC}


def find_leftovers_for(*names):
    """Sucht Benutzerordner/-dateien, die zu einem Programmnamen passen."""
    variants = _name_variants(*names)
    found = []
    roots = SEARCH_DIRS + [H]
    for root in roots:
        if not os.path.isdir(root):
            continue
        try:
            for e in os.scandir(root):
                if root == H and not e.name.startswith("."):
                    continue
                n = _norm(e.name.lstrip("."))
                if not n:
                    continue
                if n in variants or any(len(v) >= 5 and (n.startswith(v) or n.endswith(v)) for v in variants):
                    if e.is_dir(follow_symlinks=False):
                        s, c = dir_size(e.path, 2)
                    else:
                        try:
                            s, c = e.stat(follow_symlinks=False).st_size, 1
                        except OSError:
                            continue
                    found.append({"path": e.path, "size": s, "count": c, "system": False, "dir": e.is_dir(follow_symlinks=False)})
        except OSError:
            pass
    # Autostart- und Menüeinträge
    for d in (f"{H}/.config/autostart", f"{H}/.local/share/applications"):
        for f in glob.glob(f"{d}/*.desktop"):
            if _norm(os.path.basename(f)[:-8]) in variants and not any(x["path"] == f for x in found):
                found.append({"path": f, "size": os.path.getsize(f), "count": 1, "system": False, "dir": False})
    # Systemreste außerhalb der Paketverwaltung
    for root in ("/opt", "/etc", "/usr/local/share", "/usr/local/lib", "/var/lib"):
        try:
            for e in os.scandir(root):
                n = _norm(e.name)
                if n in variants:
                    s, c = dir_size(e.path, 2) if e.is_dir(follow_symlinks=False) else (0, 1)
                    found.append({"path": e.path, "size": s, "count": c, "system": True, "dir": e.is_dir(follow_symlinks=False)})
        except OSError:
            pass
    return found


def uninstall_preview(key):
    kind, _, ident = key.partition(":")
    res = {"key": key, "kind": kind, "packages": [], "flatpaks": [], "files": [], "leftovers": [], "tracked": []}
    if kind == "apt":
        res["packages"] = [ident]
        rc, listing, _ = run(["dpkg", "-L", ident], timeout=20)
        files = [l for l in listing.splitlines() if os.path.isfile(l)]
        res["files"] = {"count": len(files), "sample": files[:40]}
        rc, out, _ = run(["apt-get", "-s", "purge", ident], timeout=30)
        res["alsoRemoved"] = [p for p in re.findall(r"^Purg (\S+)", out, re.M) if p != ident]
        desktop_names = [os.path.basename(f) for f in files if f.endswith(".desktop")]
        bins = [os.path.basename(f) for f in files if "/bin/" in f]
        res["leftovers"] = find_leftovers_for(ident, *desktop_names, *bins[:5])
        # Systemordner, die dem Paket gehören, entfernt apt selbst – nur fremde behalten
        owned = set(listing.splitlines())
        res["leftovers"] = [l for l in res["leftovers"] if l["path"] not in owned]
        if res["alsoRemoved"] and _is_essential(ident):
            res["warning"] = "Achtung: Dies ist ein Systempaket. Entfernen kann das System beschädigen."
    elif kind == "flatpak":
        res["flatpaks"] = [ident]
        res["leftovers"] = [l for l in find_leftovers_for(ident) if l["path"] != f"{H}/.var/app/{ident}"]
        d = f"{H}/.var/app/{ident}"
        if os.path.isdir(d):
            s, c = dir_size(d, 3)
            res["leftovers"].insert(0, {"path": d, "size": s, "count": c, "system": False, "dir": True})
    elif kind == "appimage":
        s = os.path.getsize(ident) if os.path.exists(ident) else 0
        res["leftovers"] = [{"path": ident, "size": s, "count": 1, "system": False, "dir": False}] + \
            _desktops_pointing_to(ident) + \
            find_leftovers_for(os.path.basename(ident).split(".AppImage")[0].split("-")[0])
    elif kind == "local":
        res["leftovers"] = [{"path": ident, "size": os.path.getsize(ident), "count": 1,
                             "system": not ident.startswith(H), "dir": False}]
        target = _exec_target(ident)
        if target:
            res["leftovers"].append({"path": target, "size": os.path.getsize(target), "count": 1,
                                     "system": not target.startswith(H), "dir": False})
        res["leftovers"] += find_leftovers_for(ident)
    # Passende Aufzeichnungen aus der Installationsüberwachung
    for t in tracks():
        if t.get("state") == "done":
            tn = _norm(t["name"])
            if tn and (tn in _norm(ident) or _norm(ident) in tn):
                res["tracked"].append({"id": t["id"], "name": t["name"]})
    # doppelte entfernen
    seen = set()
    uniq = []
    for l in res["leftovers"]:
        if l["path"] not in seen:
            seen.add(l["path"])
            uniq.append(l)
    res["leftovers"] = uniq
    return res


def _exec_target(desktop_file):
    """Programmdatei eines Menüeintrags, wenn sie außerhalb der Paketverwaltung liegt."""
    import shlex
    for line in read_file(desktop_file).splitlines():
        if line.startswith("Exec="):
            try:
                parts = shlex.split(line[5:])
            except ValueError:
                parts = line[5:].split()
            parts = [p for p in parts if not re.match(r"^[A-Z_]+=", p) and p != "env"]
            if parts and os.path.isabs(parts[0]) and os.path.isfile(parts[0]) and \
                    not parts[0].startswith(("/usr/bin", "/usr/sbin", "/bin", "/sbin", "/usr/lib")):
                return parts[0]
            return None
    return None


def _desktops_pointing_to(path):
    found = []
    for d in (f"{H}/.local/share/applications", f"{H}/.config/autostart", f"{_desktop_dir()}"):
        for f in glob.glob(f"{d}/*.desktop"):
            if path in read_file(f):
                found.append({"path": f, "size": os.path.getsize(f), "count": 1, "system": False, "dir": False})
    return found


def _is_essential(pkg):
    rc, out, _ = run(["dpkg-query", "-W", "-f=${Priority} ${Essential}", pkg], timeout=10)
    return "required" in out or "important" in out or "yes" in out


# ---------------------------------------------------------------- Rückstände

KNOWN_DIRS = {"autostart", "dconf", "gtk20", "gtk30", "gtk40", "pulse", "menus", "fontconfig", "mimeapps", "user-dirs",
              "ibus", "systemd", "environmentd", "nemo", "cinnamon", "cinnamonsession", "xfce4", "gnome", "evolution",
              "keyrings", "applications", "icons", "themes", "fonts", "mime", "sounds", "trash", "recentlyused",
              "gvfsmetadata", "nautilus", "flatpak", "backgrounds", "desktopdirectories", "xorg", "session",
              "wireplumber", "pipewire", "tracker", "tracker3", "thumbnails", "fontconfig", "mesashadercache",
              "cleana", "kdeglobals", "qt5ct", "qt6ct", "kde", "goa10", "gnomeshell", "xdgdesktopportal",
              "cinnamonmenu", "monitorsxml", "gconf", "accountsservice", "abrt", "mozilla", "pki", "procps",
              "htop", "nvim", "vim", "git", "ssh", "gnupg", "npm", "nvidiasettingsrc", "nvidia", "speechdispatcher",
              "orca", "yelp", "xdgdesktopportalgtk", "gtkrc", "gtkrc20", "bashrc", "profile", "bashlogout",
              "pam_environment", "xsessionerrors", "xsessionerrorsold", "lesshst", "wgethsts", "sudoasadminsuccessful",
              "bashhistory", "pythonhistory", "viminfo", "nodereplhistory", "mintupdate", "mintinstall", "mintmenu",
              "mintwelcome", "warpinator", "hypnotix", "xreader", "xviewer", "xed", "pix", "celluloid", "transmission",
              "thunderbird", "libreoffice", "rhythmbox", "gedit", "timeshift", "gnomecalculator", "eog",
              "evince", "totem", "seahorse", "remmina", "gufw", "drawing", "mintreport", "xapps", "sticky", "bulkyrename",
              "webapps", "recentfiles", "keyboardshortcuts", "icedtea", "java", "local", "state", "share", "bin",
              "lib", "cache", "config", "var", "vscodeserver", "dbus", "gstreamer10", "mime", "dotnet",
              "kservices5", "kio", "metainfo", "caja", "electron", "electronbuilder", "electrongyp", "matplotlib",
              "conda", "mamba", "android", "cni", "csbackgrounds", "csthemes", "fontconfig", "microsoft", "tauri",
              "torch", "huggingface", "triton", "prisma", "prismanodejs", "nodegyp", "pip", "pypoetry", "virtualenv",
              "jupyter", "ipython", "keras", "nv", "computecache", "glcache", "vulkan", "radeon", "sessions",
              "secrets", "credentials", "gitcredentials", "gitconfig", "sshconfig", "nanorc", "inputrc", "zshrc",
              "applicationsmerged", "evolutiondataserver", "folks", "geoclue", "telepathy", "zeitgeist", "baloo",
              "akonadi", "kwalletd", "dolphin", "konsole", "okular", "gwenview", "kate", "spectacle", "flameshot"}


def leftovers():
    """Verwaiste Konfigurationsreste und Paketreste finden (Heuristik)."""
    installed = _pkg_list()
    names = set()
    for p in installed:
        names.add(_norm(p))
        for part in re.split(r"[\-.]", p):
            if len(part) >= 4:
                names.add(_norm(part))
    for d in os.environ.get("PATH", "").split(":") + ["/usr/games", "/opt"]:
        try:
            for e in os.scandir(d):
                names.add(_norm(e.name))
        except OSError:
            pass
    for e in _desktop_entries():
        names.add(_norm(os.path.basename(e["file"])[:-8]))
        names.add(_norm(e["name"]))
        for part in re.split(r"[\-. ]", os.path.basename(e["file"])[:-8]):
            if len(part) >= 4:
                names.add(_norm(part))
    fps = _flatpak_list()
    for f in fps:
        names.add(_norm(f))
        names.add(_norm(f.split(".")[-1]))
    for f in glob.glob(f"{H}/**/*.AppImage", recursive=False) + glob.glob(f"{H}/Applications/*.AppImage"):
        names.add(_norm(os.path.basename(f).split("-")[0].split(".")[0]))
    names |= KNOWN_DIRS

    def matches(n):
        if n in names:
            return True
        return any(len(x) >= 5 and (n.startswith(x) or x.startswith(n)) for x in names if abs(len(x) - len(n)) <= 8)

    orphans = []
    now = time.time()
    # Namen von Projektordnern und laufenden Prozessen gelten als "in Benutzung"
    try:
        for e in os.scandir(H):
            if not e.name.startswith("."):
                names.add(_norm(e.name))
    except OSError:
        pass
    try:
        import psutil
        for p in psutil.process_iter(["name", "cmdline"]):
            names.add(_norm(p.info["name"] or ""))
    except Exception:
        pass
    for root in (f"{H}/.config", f"{H}/.local/share", f"{H}/.cache", f"{H}/.var/app", H):
        try:
            for e in os.scandir(root):
                if root == H and (not e.name.startswith(".") or e.name in (".config", ".local", ".cache", ".var")):
                    continue
                # nur Ordner – einzelne Dateien sind meist Einstellungen/Zugangsdaten
                if e.is_symlink() or not e.is_dir(follow_symlinks=False):
                    continue
                raw = e.name.lstrip(".")
                n = _norm(raw)
                if len(n) < 3 or n in KNOWN_DIRS:
                    continue
                if root.endswith("/.var/app"):
                    if raw in fps:
                        continue
                elif matches(n) or matches(re.sub(r"(config|settings|data|cache|app|desktop|nodejs|cli)$", "", n) or n):
                    continue
                newest = _newest_mtime(e.path)
                age = (now - newest) / 86400
                if age < 30:
                    continue  # in den letzten 30 Tagen benutzt → nicht verwaist
                s, c = dir_size(e.path, 1.5)
                orphans.append({"path": e.path, "size": s, "count": c, "ageDays": round(age),
                                "confidence": "hoch" if age > 180 or root.endswith("/.var/app") else "mittel",
                                "dir": True})
        except OSError:
            pass
    orphans.sort(key=lambda o: (o["confidence"] != "hoch", -o["size"]))
    rc_pk = [l.split()[1] for l in run(["dpkg", "-l"], timeout=15)[1].splitlines() if l.startswith("rc ")]
    return {"orphans": orphans, "residualPackages": rc_pk}


def _newest_mtime(path, limit=4000):
    """Jüngste Änderungszeit in einem Ordner (begrenzt auf einige tausend Einträge)."""
    newest = 0
    n = 0
    for root, dirs, files in os.walk(path):
        for f in files + dirs:
            try:
                newest = max(newest, os.lstat(os.path.join(root, f)).st_mtime)
            except OSError:
                pass
            n += 1
            if n > limit:
                return newest
    if not newest:
        try:
            newest = os.lstat(path).st_mtime
        except OSError:
            pass
    return newest


def install_and_track(job, kind, target, name):
    """Programm installieren und dabei aufzeichnen."""
    job.line("Schritt 1/3: Schnappschuss vor der Installation")
    start_res = track_start(job, name)
    tid = start_res["id"]
    job.status = "running"
    job.line("Schritt 2/3: Installation")
    if kind == "deb":
        if not (target.endswith(".deb") and os.path.isfile(target)):
            job.line("Ungültige .deb-Datei")
            job.status = "error"
            return None
        run_root([{"a": "apt_install_deb", "path": target, "title": f"Installiere {os.path.basename(target)}"}], on_line=job.line)
    elif kind == "apt":
        run_root([{"a": "apt_install", "pkgs": [target], "title": f"Installiere {target}"}], on_line=job.line)
    elif kind == "flatpak":
        rc, out, err = run(["flatpak", "install", "-y", "--user", "flathub", target], timeout=1800)
        job.line((out + err)[-1500:])
    job.line("Schritt 3/3: Vergleich")
    return track_stop(job, tid)
