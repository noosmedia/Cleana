"""Einstellungen von Cleana (JSON in ~/.local/share/cleana/settings.json)."""
import copy
import threading

from .util import load_json, save_json

DEFAULTS = {
    "notify": {"enabled": True, "diskPct": 90, "cpuTemp": 85, "gpuTemp": 83, "ramPct": 92, "smart": True,
               "services": True, "updatesDays": 7, "newDevice": True, "diskForecastDays": 14, "cooldownMin": 60},
    "tray": {"enabled": True, "autostart": False, "closeToTray": True},
    "speedtest": {"intervalHours": 0, "contractDown": 0, "contractUp": 0, "last": 0},
    "maintenance": {"enabled": False, "intervalDays": 7, "cache": True, "thumbs": True, "trash": True,
                    "trashDays": 30, "tmp": True, "last": 0},
    "timeshift": {"beforeRisky": False},
    "fanNames": {},
    "theme": "dark",
    "world": "polar",
    "zoomPercent": 100,
    "bootDisabled": [],
    "ignoredServices": [],
}

_lock = threading.Lock()
_cache = None


def _merge(base, over):
    out = copy.deepcopy(base)
    for k, v in (over or {}).items():
        if isinstance(v, dict) and isinstance(out.get(k), dict):
            out[k] = _merge(out[k], v)
        else:
            out[k] = v
    return out


def zoom_percent(value):
    return value if type(value) is int and 70 <= value <= 150 else 100


def _current():
    """Nur unter _lock verwenden. Der Cache selbst bleibt intern."""
    global _cache
    if _cache is None:
        _cache = _merge(DEFAULTS, load_json("settings.json", {}))
        _cache["zoomPercent"] = zoom_percent(_cache["zoomPercent"])
    return _cache


def get():
    with _lock:
        return copy.deepcopy(_current())


def update(patch):
    """Teil-Update (verschachtelt) speichern und neuen Stand liefern."""
    global _cache
    with _lock:
        new = _merge(_current(), patch)
        new["zoomPercent"] = zoom_percent(new["zoomPercent"])
        save_json("settings.json", new)
        _cache = new
        return copy.deepcopy(new)


def replace(key, value):
    """Einen ganzen Schlüssel ersetzen (z. B. Listen oder Namens-Tabellen)."""
    global _cache
    with _lock:
        new = {**_current(), key: copy.deepcopy(value)}
        save_json("settings.json", new)
        _cache = new
