"""Langzeitverlauf in SQLite: Minutenmittel (30 Tage) und stündliche Belegung der Laufwerke (1 Jahr)."""
import sqlite3
import threading
import time

import psutil

from .util import DATA_DIR

DB = DATA_DIR / "history.db"
KEYS = ("cpu", "mem", "swap", "cpuTemp", "gpuUtil", "gpuTemp", "rx", "tx", "diskR", "diskW")
COLS = ("cpu", "mem", "swap", "cpu_temp", "gpu_util", "gpu_temp", "rx", "tx", "disk_r", "disk_w")


class History:
    def __init__(self):
        self.lock = threading.Lock()
        self.conn = sqlite3.connect(str(DB), check_same_thread=False)
        self.conn.execute("PRAGMA journal_mode=WAL")
        self.conn.execute(f"CREATE TABLE IF NOT EXISTS metrics (ts INTEGER PRIMARY KEY, {', '.join(c + ' REAL' for c in COLS)})")
        self.conn.execute("CREATE TABLE IF NOT EXISTS disk (ts INTEGER, mount TEXT, used INTEGER, total INTEGER, PRIMARY KEY (ts, mount))")
        self.conn.commit()
        self.acc = {k: [] for k in KEYS}
        self.minute = int(time.time() // 60)
        self.last_disk = 0
        try:
            r = self.conn.execute("SELECT MAX(ts) FROM disk").fetchone()
            self.last_disk = r[0] or 0
        except Exception:
            pass

    def add(self, sample):
        """Wird jede Sekunde vom Messer aufgerufen."""
        m = int(sample["t"] // 60)
        if m != self.minute:
            self._flush(self.minute)
            self.minute = m
        g = sample.get("gpu") or {}
        vals = {"cpu": sample.get("cpu"), "mem": sample.get("mem"), "swap": sample.get("swap"),
                "cpuTemp": sample.get("cpuTemp"), "gpuUtil": g.get("util"), "gpuTemp": g.get("temp"),
                "rx": sample.get("rx"), "tx": sample.get("tx"), "diskR": sample.get("diskR"), "diskW": sample.get("diskW")}
        for k, v in vals.items():
            if v is not None:
                self.acc[k].append(v)
        if time.time() - self.last_disk >= 3600:
            self._disk_snapshot()

    def _flush(self, minute):
        row = []
        for k in KEYS:
            a = self.acc[k]
            row.append(sum(a) / len(a) if a else None)
        self.acc = {k: [] for k in KEYS}
        if all(v is None for v in row):
            return
        with self.lock:
            try:
                self.conn.execute(f"INSERT OR REPLACE INTO metrics (ts, {', '.join(COLS)}) VALUES (?{', ?' * len(COLS)})",
                                  [minute * 60] + row)
                self.conn.execute("DELETE FROM metrics WHERE ts < ?", (int(time.time()) - 31 * 86400,))
                self.conn.commit()
            except Exception:
                pass

    def _disk_snapshot(self):
        now = int(time.time())
        self.last_disk = now
        rows = []
        seen = set()
        for p in psutil.disk_partitions(all=False):
            if p.mountpoint in seen or p.mountpoint.startswith(("/snap", "/boot")) or p.fstype in ("squashfs", "overlay"):
                continue
            seen.add(p.mountpoint)
            try:
                u = psutil.disk_usage(p.mountpoint)
                rows.append((now, p.mountpoint, u.used, u.total))
            except Exception:
                pass
        with self.lock:
            try:
                self.conn.executemany("INSERT OR REPLACE INTO disk VALUES (?, ?, ?, ?)", rows)
                self.conn.execute("DELETE FROM disk WHERE ts < ?", (now - 400 * 86400,))
                self.conn.commit()
            except Exception:
                pass

    def query(self, rng="24h"):
        span = {"1h": 3600, "24h": 86400, "7d": 7 * 86400, "30d": 30 * 86400}.get(rng, 86400)
        bucket = {"1h": 60, "24h": 300, "7d": 1800, "30d": 3 * 3600}.get(rng, 300)
        since = int(time.time()) - span
        sel = ", ".join(f"AVG({c}), MAX({c})" for c in COLS)
        with self.lock:
            rows = self.conn.execute(f"SELECT (ts / {bucket}) * {bucket} AS b, {sel} FROM metrics WHERE ts >= ? GROUP BY b ORDER BY b",
                                     (since,)).fetchall()
            first = self.conn.execute("SELECT MIN(ts) FROM metrics").fetchone()[0]
        out = {"range": rng, "bucket": bucket, "since": since, "t": [r[0] for r in rows], "first": first}
        for i, k in enumerate(KEYS):
            out[k] = [r[1 + i * 2] for r in rows]
            out[k + "Max"] = [r[2 + i * 2] for r in rows]
        # Zusammenfassung
        def stat(k):
            v = [x for x in out[k] if x is not None]
            m = [x for x in out[k + "Max"] if x is not None]
            return {"avg": sum(v) / len(v) if v else None, "max": max(m) if m else None}
        out["summary"] = {k: stat(k) for k in KEYS}
        out["summary"]["rxTotal"] = sum((x or 0) * bucket for x in out["rx"])
        out["summary"]["txTotal"] = sum((x or 0) * bucket for x in out["tx"])
        return out

    def disks(self):
        """Verlauf und Prognose der Belegung je Laufwerk."""
        with self.lock:
            rows = self.conn.execute("SELECT ts, mount, used, total FROM disk WHERE ts >= ? ORDER BY ts",
                                     (int(time.time()) - 90 * 86400,)).fetchall()
        by = {}
        for ts, mount, used, total in rows:
            by.setdefault(mount, []).append((ts, used, total))
        out = []
        for mount, pts in by.items():
            total = pts[-1][2]
            used = pts[-1][1]
            fc = forecast(pts)
            out.append({"mount": mount, "points": [[p[0], p[1]] for p in pts], "used": used, "total": total, **fc})
        out.sort(key=lambda d: d["mount"])
        return out


def forecast(pts):
    """Lineare Regression der letzten 30 Tage → Tag, an dem das Laufwerk voll ist."""
    now = time.time()
    recent = [p for p in pts if p[0] >= now - 30 * 86400]
    if len(recent) < 2 or recent[-1][0] - recent[0][0] < 2 * 86400:
        return {"trendPerDay": None, "fullAt": None, "forecastNote": "Noch zu wenig Verlauf (mindestens 2 Tage nötig)."}
    n = len(recent)
    xs = [p[0] for p in recent]
    ys = [p[1] for p in recent]
    mx, my = sum(xs) / n, sum(ys) / n
    den = sum((x - mx) ** 2 for x in xs)
    slope = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / den if den else 0
    per_day = slope * 86400
    total = recent[-1][2]
    free = total - recent[-1][1]
    if per_day <= 0:
        return {"trendPerDay": per_day, "fullAt": None, "forecastNote": "Belegung steigt nicht – kein Volllaufen absehbar."}
    days = free / per_day
    return {"trendPerDay": per_day, "fullAt": now + days * 86400, "daysLeft": days,
            "forecastNote": f"Bei gleichem Tempo voll in etwa {days:.0f} Tagen."}
