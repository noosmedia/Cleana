"""Rauchtest: Server starten und alle Lese-Schnittstellen einmal abrufen.

    python tests/smoke_api.py            Quellcode prüfen
    python tests/smoke_api.py --url URL  laufendes Cleana (z. B. gebautes Programm) prüfen

Endet mit Fehlercode 1, wenn eine Schnittstelle abstürzt (HTTP 500) oder nicht antwortet.
"""
import json
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

GET_PATHS = [
    "/api/live", "/api/overview", "/api/system", "/api/processes", "/api/disks", "/api/network",
    "/api/connections", "/api/neighbors", "/api/netdiag", "/api/speedhistory", "/api/traffic",
    "/api/cleanscan", "/api/repairs", "/api/programs", "/api/packages", "/api/tracks", "/api/leftovers",
    "/api/startup", "/api/updates", "/api/logs", "/api/insights", "/api/history", "/api/history/disks",
    "/api/gpuprocs", "/api/netproc", "/api/devices", "/api/security", "/api/boot", "/api/settings",
    "/api/events", "/api/files/last", "/api/jobs",
]
PAGES = ["/", "/style.css", "/app.js", "/assets/cleana.svg"]


def fetch(url, timeout=90):
    t = time.time()
    try:
        with urllib.request.urlopen(url, timeout=timeout) as r:
            body = r.read()
            return r.status, body, time.time() - t
    except urllib.error.HTTPError as ex:
        return ex.code, ex.read(), time.time() - t
    except Exception as ex:  # noqa
        return 0, str(ex).encode(), time.time() - t


def main():
    if "--url" in sys.argv:
        url = sys.argv[sys.argv.index("--url") + 1]
    else:
        from cleana_app import server
        _srv, url = server.start(0)
    base, token = url.split("/?token=")
    print(f"Cleana unter {base}")
    bad = 0
    for p in PAGES + GET_PATHS:
        sep = "&" if "?" in p else "?"
        code, body, dt = fetch(f"{base}{p}{sep}token={token}")
        note = ""
        if p.startswith("/api/"):
            try:
                data = json.loads(body or b"null")
                note = (data.get("error") if isinstance(data, dict) and data.get("error") else
                        f"{type(data).__name__} mit {len(data)} Einträgen" if hasattr(data, "__len__") else "")
            except Exception:
                note = "keine gültigen JSON-Daten"
                code = code if code != 200 else 599
        ok = code == 200
        bad += not ok
        print(f"{'OK  ' if ok else 'FEHLER'} {code:3d} {dt:5.1f}s  {p:24s} {str(note)[:110]}")
    print(f"\n{len(PAGES) + len(GET_PATHS) - bad} von {len(PAGES) + len(GET_PATHS)} in Ordnung")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
