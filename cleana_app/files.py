"""Dateien: Speicherplatz-Karte, Duplikate, große alte Dateien, sicheres Verschieben in den Papierkorb."""
import glob
import hashlib
import os
import stat
import subprocess
import time

from .util import HOME

H = str(HOME)
SKIP_ROOTS = ("/proc", "/sys", "/dev", "/run", "/snap", "/tmp/.X11-unix")
SKIP_NAMES = {".git", "node_modules", "__pycache__", ".cache", "Trash", ".Trash-1000", ".venv", "venv", ".npm", ".cargo",
              ".rustup", "site-packages", ".gradle", ".m2", ".local/share/Trash"}
IMG_EXT = (".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp", ".svg", ".heic", ".tif", ".tiff")
VID_EXT = (".mp4", ".mkv", ".mov", ".avi", ".webm", ".m4v", ".wmv", ".flv")
AUD_EXT = (".mp3", ".flac", ".wav", ".ogg", ".m4a", ".aac", ".opus")
DOC_EXT = (".pdf", ".doc", ".docx", ".odt", ".xls", ".xlsx", ".ods", ".ppt", ".pptx", ".txt", ".md", ".epub")
ARC_EXT = (".zip", ".tar", ".gz", ".xz", ".zst", ".7z", ".rar", ".deb", ".iso", ".img", ".appimage", ".bz2")


def kind_of(name):
    n = name.lower()
    if n.endswith(IMG_EXT):
        return "Bild"
    if n.endswith(VID_EXT):
        return "Video"
    if n.endswith(AUD_EXT):
        return "Audio"
    if n.endswith(DOC_EXT):
        return "Dokument"
    if n.endswith(ARC_EXT):
        return "Archiv"
    return "Datei"


def default_roots():
    roots = [H]
    for m in glob.glob("/media/*/*"):
        if os.path.ismount(m):
            roots.append(m)
    return roots


# ---------------------------------------------------------------- Speicherplatz-Karte

def _tree_size(path, dev, job=None, counter=None):
    total = 0
    files = 0
    stack = [path]
    while stack:
        d = stack.pop()
        try:
            with os.scandir(d) as it:
                for e in it:
                    try:
                        st = e.stat(follow_symlinks=False)
                    except OSError:
                        continue
                    if stat.S_ISDIR(st.st_mode):
                        if st.st_dev == dev and not e.path.startswith(SKIP_ROOTS):
                            stack.append(e.path)
                    elif stat.S_ISREG(st.st_mode):
                        total += st.st_blocks * 512
                        files += 1
                        if counter is not None:
                            counter[0] += 1
                            if job and counter[0] % 20000 == 0:
                                job.result = {"scanned": counter[0]}
        except OSError:
            pass
    return total, files


def map_scan(job, path):
    """Größe aller direkten Unterordner/Dateien eines Ordners (nur dieses Dateisystem)."""
    path = os.path.realpath(path or "/")
    if not os.path.isdir(path):
        raise ValueError("Ordner nicht gefunden")
    dev = os.lstat(path).st_dev
    children = []
    loose_size = loose_count = 0
    counter = [0]
    try:
        entries = list(os.scandir(path))
    except OSError as ex:
        raise ValueError(f"Kein Zugriff: {ex}")
    n = max(1, len(entries))
    for i, e in enumerate(entries):
        try:
            st = e.stat(follow_symlinks=False)
        except OSError:
            continue
        if stat.S_ISDIR(st.st_mode):
            if e.path.startswith(SKIP_ROOTS) or e.path in SKIP_ROOTS:
                continue
            other_fs = st.st_dev != dev
            if other_fs:
                children.append({"name": e.name, "path": e.path, "dir": True, "size": 0, "count": 0, "mount": True})
            else:
                s, c = _tree_size(e.path, dev, job, counter)
                children.append({"name": e.name, "path": e.path, "dir": True, "size": s, "count": c})
        elif stat.S_ISREG(st.st_mode):
            size = st.st_blocks * 512
            if size >= 50 * 1024 * 1024:
                children.append({"name": e.name, "path": e.path, "dir": False, "size": size, "count": 1, "kind": kind_of(e.name)})
            else:
                loose_size += size
                loose_count += 1
        job.progress = (i + 1) / n
        job.line(f"{e.name}")
    if loose_count:
        children.append({"name": f"{loose_count} kleinere Dateien", "path": path, "dir": False, "loose": True,
                         "size": loose_size, "count": loose_count})
    children.sort(key=lambda c: -c["size"])
    try:
        vfs = os.statvfs(path)
        fs = {"total": vfs.f_blocks * vfs.f_frsize, "free": vfs.f_bavail * vfs.f_frsize}
    except OSError:
        fs = None
    res = {"path": path, "parent": os.path.dirname(path) if path != "/" else None, "children": children,
           "size": sum(c["size"] for c in children), "fs": fs, "writable": os.access(path, os.W_OK), "t": time.time()}
    job.result = res
    return res


# ---------------------------------------------------------------- Duplikate

def _skip_dir(name, path):
    return name in SKIP_NAMES or path.startswith(SKIP_ROOTS) or path.endswith("/.local/share/Trash")


def _walk_files(roots, min_size, job, on_file):
    seen_dev_ino = set()
    n = 0
    for root in roots:
        stack = [root]
        while stack:
            d = stack.pop()
            try:
                with os.scandir(d) as it:
                    for e in it:
                        try:
                            if e.is_symlink():
                                continue
                            if e.is_dir(follow_symlinks=False):
                                if not _skip_dir(e.name, e.path):
                                    stack.append(e.path)
                                continue
                            st = e.stat(follow_symlinks=False)
                        except OSError:
                            continue
                        if not stat.S_ISREG(st.st_mode) or st.st_size < min_size:
                            continue
                        key = (st.st_dev, st.st_ino)
                        if key in seen_dev_ino:
                            continue  # Hardlink – kein echtes Duplikat
                        seen_dev_ino.add(key)
                        on_file(e.path, st)
                        n += 1
                        if n % 5000 == 0:
                            job.result = {"phase": "Suche", "files": n}
            except OSError:
                pass
    return n


def _hash(path, limit=None):
    h = hashlib.blake2b(digest_size=16)
    try:
        with open(path, "rb") as f:
            if limit:
                h.update(f.read(limit))
            else:
                for chunk in iter(lambda: f.read(1024 * 1024), b""):
                    h.update(chunk)
        return h.hexdigest()
    except OSError:
        return None


def duplicates(job, roots=None, min_mb=1):
    roots = [r for r in (roots or default_roots()) if os.path.isdir(r)]
    job.line("Suche Dateien in: " + ", ".join(roots))
    by_size = {}

    def add(path, st):
        by_size.setdefault(st.st_size, []).append((path, st.st_mtime))
    total_files = _walk_files(roots, int(min_mb * 1024 * 1024), job, add)
    cand = {s: v for s, v in by_size.items() if len(v) > 1}
    job.line(f"{total_files} Dateien geprüft, {sum(len(v) for v in cand.values())} mit gleicher Größe.")
    job.progress = 0.3
    # Stufe 1: Anfang der Datei vergleichen
    groups = []
    items = sorted(cand.items(), key=lambda kv: -kv[0])
    nn = max(1, len(items))
    for i, (size, files) in enumerate(items):
        head = {}
        for p, m in files:
            k = _hash(p, 65536)
            if k:
                head.setdefault(k, []).append((p, m))
        for hfiles in head.values():
            if len(hfiles) < 2:
                continue
            full = {}
            for p, m in hfiles:
                k = _hash(p) if size > 65536 else "same"
                if k:
                    full.setdefault(k, []).append((p, m))
            for ffiles in full.values():
                if len(ffiles) > 1:
                    groups.append({"size": size, "wasted": size * (len(ffiles) - 1), "kind": kind_of(ffiles[0][0]),
                                   "files": [{"path": p, "mtime": m} for p, m in sorted(ffiles, key=lambda x: x[1])]})
        job.progress = 0.3 + 0.7 * (i + 1) / nn
        if i % 50 == 0:
            job.result = {"phase": "Vergleiche Inhalte", "groups": len(groups)}
    groups.sort(key=lambda g: -g["wasted"])
    res = {"groups": groups[:2000], "groupCount": len(groups), "wasted": sum(g["wasted"] for g in groups),
           "scanned": total_files, "roots": roots, "minMb": min_mb, "finished": time.time()}
    job.result = res
    job.line(f"{len(groups)} Gruppen doppelter Dateien, {res['wasted'] / 1e9:.2f} GB doppelt belegt.")
    return res


# ---------------------------------------------------------------- Große, alte Dateien

def large_old(job, roots=None, min_mb=500, days=365):
    roots = [r for r in (roots or default_roots()) if os.path.isdir(r)]
    cutoff = time.time() - days * 86400
    found = []

    def add(path, st):
        last = max(st.st_mtime, st.st_atime)
        if last <= cutoff:
            found.append({"path": path, "size": st.st_size, "mtime": st.st_mtime, "atime": st.st_atime,
                          "last": last, "kind": kind_of(path)})
    n = _walk_files(roots, int(min_mb * 1024 * 1024), job, add)
    found.sort(key=lambda f: -f["size"])
    res = {"files": found[:1000], "total": sum(f["size"] for f in found), "count": len(found), "scanned": n,
           "roots": roots, "minMb": min_mb, "days": days, "finished": time.time()}
    job.result = res
    job.line(f"{len(found)} große Dateien, seit {days} Tagen unberührt.")
    return res


# ---------------------------------------------------------------- Papierkorb

PROTECT_HOME_TOP = {"", "Dokumente", "Bilder", "Musik", "Videos", "Downloads", "Schreibtisch", "Öffentlich", "Vorlagen",
                    "Documents", "Pictures", "Music", "Desktop", "Public", "Templates"}


def can_trash(path):
    p = os.path.realpath(path)
    if not os.path.lexists(p) or p.count("/") < 2:
        return False, "Pfad ungültig"
    if p.startswith(H):
        rel = os.path.relpath(p, H)
        if rel in PROTECT_HOME_TOP or rel == ".":
            return False, "Persönlicher Hauptordner – geschützt"
        if rel.split("/")[0] in (".config", ".local", ".ssh", ".gnupg") and rel.count("/") < 1:
            return False, "Systemordner im Benutzerordner – geschützt"
    elif not p.startswith("/media/"):
        return False, "Nur Dateien im Benutzerordner und auf eingehängten Laufwerken"
    try:
        if os.lstat(p).st_uid != os.getuid():
            return False, "Gehört einem anderen Benutzer"
    except OSError as ex:
        return False, str(ex)
    if p.startswith("/media/") and p.count("/") <= 3:
        return False, "Laufwerks-Hauptordner – geschützt"
    return True, ""


def trash(paths):
    ok, failed = [], []
    for p in paths:
        good, why = can_trash(p)
        if not good:
            failed.append({"path": p, "why": why})
            continue
        r = subprocess.run(["gio", "trash", p], capture_output=True, text=True)
        if r.returncode == 0:
            ok.append(p)
        else:
            failed.append({"path": p, "why": (r.stderr or "Fehler").strip()[:200]})
    return {"ok": ok, "failed": failed}
