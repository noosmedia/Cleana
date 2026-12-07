import json
import os
import shutil
import subprocess
import time
from pathlib import Path

HOME = Path.home()
DATA_DIR = HOME / ".local" / "share" / "cleana"
DATA_DIR.mkdir(parents=True, exist_ok=True)
APP_DIR = Path(__file__).resolve().parent
ROOT_HELPER = APP_DIR / "root_helper.py"


def run(cmd, timeout=20, env=None, input=None):
    """Befehl ausführen, (returncode, stdout, stderr) liefern – wirft nie."""
    try:
        e = dict(os.environ, LC_ALL="C", LANG="C")
        if env:
            e.update(env)
        p = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout, env=e, input=input)
        return p.returncode, p.stdout, p.stderr
    except FileNotFoundError:
        return 127, "", f"{cmd[0]} nicht gefunden"
    except subprocess.TimeoutExpired:
        return 124, "", "Zeitüberschreitung"
    except Exception as ex:  # noqa
        return 1, "", str(ex)


def which(name):
    return shutil.which(name) is not None


def read_file(path, default=""):
    try:
        with open(path, "r", errors="replace") as f:
            return f.read().strip()
    except Exception:
        return default


def dir_size(path, max_seconds=8.0):
    """Größe eines Ordners in Bytes (ohne Symlinks zu folgen)."""
    total = 0
    count = 0
    start = time.time()
    stack = [str(path)]
    while stack:
        if time.time() - start > max_seconds:
            break
        d = stack.pop()
        try:
            with os.scandir(d) as it:
                for e in it:
                    try:
                        if e.is_symlink():
                            continue
                        if e.is_dir(follow_symlinks=False):
                            stack.append(e.path)
                        else:
                            total += e.stat(follow_symlinks=False).st_blocks * 512
                            count += 1
                    except OSError:
                        pass
        except OSError:
            pass
    return total, count


def load_json(name, default):
    p = DATA_DIR / name
    try:
        return json.loads(p.read_text())
    except Exception:
        return default


def save_json(name, data):
    p = DATA_DIR / name
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1))
    tmp.replace(p)


def run_root(actions, timeout=3600, on_line=None):
    """Aktionen über pkexec mit dem Root-Helfer ausführen (eine Passwortabfrage)."""
    spec = json.dumps(actions)
    cmd = ["pkexec", "/usr/bin/python3", str(ROOT_HELPER), spec, str(os.getuid())]
    try:
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
                             env=dict(os.environ, LC_ALL="C.UTF-8"))
    except Exception as ex:
        if on_line:
            on_line(f"Fehler: {ex}")
        return 1
    start = time.time()
    for line in p.stdout:
        if on_line:
            on_line(line.rstrip("\n"))
        if time.time() - start > timeout:
            p.kill()
            break
    p.wait()
    if p.returncode in (126, 127) and on_line:
        on_line("Admin-Freigabe abgebrochen oder abgelehnt.")
    return p.returncode
