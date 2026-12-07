"""Bereinigung: erst scannen, dann gezielt löschen."""
import glob
import os
import re
import shutil
import time

from .util import HOME, dir_size, run, run_root

C = HOME / ".cache"

BROWSER_CACHES = {
    "Google Chrome": [C / "google-chrome"],
    "Chromium": [C / "chromium"],
    "Brave": [C / "BraveSoftware"],
    "Firefox": [C / "mozilla"],
    "Microsoft Edge": [C / "microsoft-edge"],
    "Vivaldi": [C / "vivaldi"],
    "Opera": [C / "opera"],
}
DEV_CACHES = {
    "npm": [HOME / ".npm" / "_cacache"],
    "pip": [C / "pip"],
    "Go Build": [C / "go-build"],
    "Cargo Registry": [HOME / ".cargo" / "registry" / "cache"],
    "Yarn": [C / "yarn"],
    "pnpm": [HOME / ".local" / "share" / "pnpm" / "store"],
    "Gradle": [HOME / ".gradle" / "caches"],
    "Maven": [HOME / ".m2" / "repository"],
    "uv": [C / "uv"],
    "Hugging Face": [C / "huggingface"],
    "Bun": [HOME / ".bun" / "install" / "cache"],
}
EXCLUDE_FROM_GENERIC = {"thumbnails", "google-chrome", "chromium", "BraveSoftware", "mozilla", "microsoft-edge",
                        "vivaldi", "opera", "pip", "go-build", "yarn", "uv", "huggingface", "cleana"}


def _size(paths):
    tot = cnt = 0
    for p in paths:
        if os.path.exists(p):
            s, c = dir_size(p, 6)
            tot += s
            cnt += c
    return tot, cnt


def _item(id_, label, paths, desc, safe=True):
    size, count = _size(paths)
    return {"id": id_, "label": label, "size": size, "count": count, "paths": [str(p) for p in paths],
            "desc": desc, "safe": safe}


def scan():
    cats = []
    # Programm-Cache: Unterordner einzeln
    items = []
    if C.exists():
        for e in sorted(os.scandir(C), key=lambda e: e.name.lower()):
            if e.name in EXCLUDE_FROM_GENERIC or e.is_symlink():
                continue
            if e.is_dir():
                s, c = dir_size(e.path, 3)
            else:
                try:
                    s, c = e.stat().st_size, 1
                except OSError:
                    continue
            if s > 64 * 1024:
                items.append({"id": "cache:" + e.name, "label": e.name, "size": s, "count": c, "paths": [e.path],
                              "desc": "Zwischenspeicher – wird bei Bedarf neu erstellt", "safe": True})
    items.sort(key=lambda i: -i["size"])
    cats.append({"id": "appcache", "title": "Programm-Zwischenspeicher", "icon": "box", "root": False,
                 "desc": "Cache-Ordner von Programmen in ~/.cache. Gefahrlos – Programme legen ihn neu an.",
                 "items": items})
    cats.append({"id": "thumbs", "title": "Vorschaubilder", "icon": "image", "root": False,
                 "desc": "Miniaturansichten der Dateiverwaltung. Werden beim Öffnen neu erzeugt.",
                 "items": [_item("thumbs", "Vorschaubilder", [C / "thumbnails"], "~/.cache/thumbnails")]})
    trash = [HOME / ".local" / "share" / "Trash"] + [p for p in glob.glob("/media/*/*/.Trash-" + str(os.getuid()))]
    cats.append({"id": "trash", "title": "Papierkorb", "icon": "trash", "root": False,
                 "desc": "Gelöschte Dateien im Papierkorb (auch auf eingehängten Laufwerken). Endgültig!",
                 "items": [_item("trash", "Papierkorb", trash, "Inhalt wird endgültig gelöscht", safe=False)]})
    b_items = [_item("browser:" + k, k, v, "Browser-Cache (keine Passwörter/Verläufe)") for k, v in BROWSER_CACHES.items()
               if any(os.path.exists(p) for p in v)]
    cats.append({"id": "browser", "title": "Browser-Cache", "icon": "globe", "root": False,
                 "desc": "Zwischengespeicherte Webseiten. Logins, Lesezeichen und Verlauf bleiben erhalten. Browser vorher schließen.",
                 "items": b_items})
    special = {"Hugging Face": "Heruntergeladene KI-Modelle! Werden bei Bedarf neu geladen (oft viele GB)",
               "Maven": "Maven-Bibliotheken, werden beim nächsten Build neu geladen"}
    d_items = [_item("dev:" + k, k, v, special.get(k, "Paket-Cache, wird beim nächsten Build neu geladen"),
                     safe=k != "Hugging Face") for k, v in DEV_CACHES.items()
               if any(os.path.exists(p) for p in v)]
    d_items.sort(key=lambda i: -i["size"])
    cats.append({"id": "dev", "title": "Entwickler-Caches", "icon": "code", "root": False,
                 "desc": "Download-Caches von Paketmanagern (npm, pip, Cargo …). Neu-Download kostet Zeit und Datenvolumen.",
                 "items": d_items})
    tmp_items = []
    tmp_size = tmp_count = 0
    cutoff = time.time() - 2 * 86400
    uid = os.getuid()
    tmp_paths = []
    try:
        for e in os.scandir("/tmp"):
            try:
                st = e.stat(follow_symlinks=False)
                if st.st_uid == uid and st.st_mtime < cutoff and not e.name.startswith(("ssh-", ".X", "systemd-", "claude-")):
                    if e.is_dir(follow_symlinks=False):
                        s, c = dir_size(e.path, 1)
                    else:
                        s, c = st.st_blocks * 512, 1
                    tmp_size += s
                    tmp_count += c
                    tmp_paths.append(e.path)
            except OSError:
                pass
    except OSError:
        pass
    tmp_items.append({"id": "tmp", "label": "Eigene temporäre Dateien älter als 2 Tage", "size": tmp_size, "count": tmp_count,
                      "paths": tmp_paths, "desc": "/tmp", "safe": True})
    misc = []
    for f, lbl in ((HOME / ".xsession-errors.old", "Alte Sitzungsfehler"),
                   (HOME / ".local" / "share" / "recently-used.xbel", "Liste zuletzt geöffneter Dateien")):
        if f.exists():
            misc.append({"id": "misc:" + f.name, "label": lbl, "size": f.stat().st_size, "count": 1, "paths": [str(f)],
                         "desc": str(f), "safe": True})
    cats.append({"id": "temp", "title": "Temporäre Dateien & Spuren", "icon": "clock", "root": False,
                 "desc": "Alte temporäre Dateien und Nutzungsspuren.", "items": tmp_items + misc})

    # ------------------------------ System (Admin)
    sys_items = []
    debs = glob.glob("/var/cache/apt/archives/*.deb") + glob.glob("/var/cache/apt/archives/partial/*")
    sys_items.append({"id": "apt_clean", "label": "Heruntergeladene Paketdateien (APT)", "size": sum(_fsize(d) for d in debs),
                      "count": len(debs), "desc": "/var/cache/apt/archives", "safe": True})
    rc, out, _ = run(["journalctl", "--disk-usage"], timeout=10)
    m = re.search(r"take up ([\d.]+)([KMGT]?)", out)
    jsize = int(float(m.group(1)) * {"": 1, "K": 1024, "M": 1024**2, "G": 1024**3, "T": 1024**4}[m.group(2)]) if m else 0
    sys_items.append({"id": "journal_vacuum", "label": "Systemprotokoll (Journal) auf 200 MB / 14 Tage kürzen",
                      "size": max(0, jsize - 200 * 1024**2), "count": 0, "desc": f"Aktuell {_h(jsize)} belegt", "safe": True})
    old = [f for f in glob.glob("/var/log/**/*", recursive=True) if re.search(r"\.(\d+|gz|old|xz)$", f)]
    sys_items.append({"id": "old_logs", "label": "Alte, rotierte Protokolldateien", "size": sum(_fsize(f) for f in old),
                      "count": len(old), "desc": "/var/log/*.gz, *.1 …", "safe": True})
    auto = autoremove_list()
    sys_items.append({"id": "apt_autoremove", "label": "Nicht mehr benötigte Pakete (inkl. alter Kernel)",
                      "size": sum(p["size"] for p in auto), "count": len(auto),
                      "desc": ", ".join(p["name"] for p in auto[:8]) + (" …" if len(auto) > 8 else ""), "safe": True,
                      "pkgs": [p["name"] for p in auto]})
    rcp = residual_packages()
    sys_items.append({"id": "purge_rc", "label": "Konfigurationsreste deinstallierter Pakete", "size": 0, "count": len(rcp),
                      "desc": ", ".join(rcp[:8]) + (" …" if len(rcp) > 8 else ""), "safe": True, "pkgs": rcp})
    cores = glob.glob("/var/lib/systemd/coredump/*") + glob.glob("/var/crash/*")
    sys_items.append({"id": "coredumps", "label": "Absturzberichte (Core-Dumps)", "size": sum(_fsize(f) for f in cores),
                      "count": len(cores), "desc": "/var/crash, /var/lib/systemd/coredump", "safe": True})
    sys_items.append({"id": "var_tmp", "label": "Temporäre Systemdateien älter als 7 Tage", "size": _old_size("/var/tmp", 7),
                      "count": 0, "desc": "/var/tmp", "safe": True})
    if shutil.which("flatpak"):
        sys_items.append({"id": "flatpak_unused", "label": "Ungenutzte Flatpak-Laufzeiten", "size": 0, "count": 0,
                          "desc": "flatpak uninstall --unused", "safe": True})
    cats.append({"id": "system", "title": "System (Admin-Passwort nötig)", "icon": "shield", "root": True,
                 "desc": "Paket-Cache, Protokolle, alte Kernel und Paketreste. Erfordert eine Passwortabfrage.",
                 "items": sys_items})
    total = sum(i["size"] for c in cats for i in c["items"])
    return {"categories": cats, "total": total, "scanned": time.time()}


def _fsize(p):
    try:
        return os.lstat(p).st_blocks * 512
    except OSError:
        return 0


def _old_size(base, days):
    cutoff = time.time() - days * 86400
    tot = 0
    for root, _, files in os.walk(base):
        for f in files:
            try:
                st = os.lstat(os.path.join(root, f))
                if st.st_mtime < cutoff:
                    tot += st.st_blocks * 512
            except OSError:
                pass
    return tot


def _h(n):
    for u in ("B", "KB", "MB", "GB", "TB"):
        if n < 1024:
            return f"{n:.1f} {u}"
        n /= 1024
    return f"{n:.1f} PB"


def autoremove_list():
    rc, out, _ = run(["apt-get", "-s", "autoremove"], timeout=30)
    names = re.findall(r"^Remv (\S+)", out, re.M)
    if not names:
        return []
    rc, out, _ = run(["dpkg-query", "-W", "-f=${Package}\t${Installed-Size}\n"] + names, timeout=15)
    sizes = {}
    for line in out.splitlines():
        p = line.split("\t")
        if len(p) == 2 and p[1].isdigit():
            sizes[p[0]] = int(p[1]) * 1024
    return [{"name": n, "size": sizes.get(n, 0)} for n in names]


def residual_packages():
    rc, out, _ = run(["dpkg", "-l"], timeout=15)
    return [l.split()[1] for l in out.splitlines() if l.startswith("rc ")]


def _clear(path, job):
    """Inhalt löschen; bei Ordnern den Ordner selbst behalten."""
    freed = 0
    p = str(path)
    if not os.path.lexists(p):
        return 0
    if os.path.isdir(p) and not os.path.islink(p):
        for e in os.scandir(p):
            try:
                if e.is_dir(follow_symlinks=False):
                    s, _ = dir_size(e.path, 5)
                    shutil.rmtree(e.path, ignore_errors=True)
                    freed += s
                else:
                    s = e.stat(follow_symlinks=False).st_blocks * 512
                    os.remove(e.path)
                    freed += s
            except Exception as ex:
                job.line(f"  übersprungen: {e.path} ({ex.__class__.__name__})")
    else:
        try:
            freed = os.lstat(p).st_blocks * 512
            os.remove(p)
        except Exception as ex:
            job.line(f"  übersprungen: {p} ({ex})")
    return freed


def clean(job, selection, scan_result):
    """selection: Liste von Item-IDs."""
    sel = set(selection)
    user_items, root_actions = [], []
    for cat in scan_result["categories"]:
        for it in cat["items"]:
            if it["id"] not in sel:
                continue
            if cat["root"]:
                a = {"a": it["id"], "title": it["label"]}
                if it.get("pkgs") is not None:
                    if not it["pkgs"]:
                        continue
                    a["pkgs"] = it["pkgs"]
                root_actions.append(a)
            else:
                user_items.append(it)
    freed = 0
    n = len(user_items) + (1 if root_actions else 0)
    for i, it in enumerate(user_items):
        job.line(f"Bereinige {it['label']} …")
        f = 0
        for p in it["paths"]:
            if it["id"] == "tmp" or it["id"].startswith("misc:"):
                try:
                    if os.path.isdir(p) and not os.path.islink(p):
                        shutil.rmtree(p, ignore_errors=True)
                    else:
                        os.remove(p)
                    f += 0
                except Exception:
                    pass
            else:
                f += _clear(p, job)
        if it["id"] in ("tmp",) or it["id"].startswith("misc:"):
            f = it["size"]
        freed += f
        job.line(f"  {_h(f)} freigegeben")
        job.progress = (i + 1) / max(1, n)
    root_freed = sum(it["size"] for cat in scan_result["categories"] if cat["root"]
                     for it in cat["items"] if it["id"] in sel)
    if root_actions:
        job.line("Systembereinigung – bitte Admin-Passwort eingeben …")
        rc = run_root(root_actions, on_line=job.line)
        if rc == 0:
            freed += root_freed
        else:
            job.line("Systembereinigung nicht (vollständig) ausgeführt.")
    job.result = {"freed": freed}
    job.line(f"Fertig – insgesamt etwa {_h(freed)} freigegeben.")
    return job.result
