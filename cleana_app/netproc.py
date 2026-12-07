"""Netzwerkverkehr pro Programm – ohne Admin-Rechte über die TCP-Statistik von `ss`.

Erfasst TCP-Verbindungen der eigenen Programme. Verkehr von Diensten anderer Benutzer (root)
und reiner UDP-Verkehr (z. B. manche Videoanrufe) sind nicht zuordenbar.
"""
import re
import threading
import time

from .util import run

RE_HEAD = re.compile(r"^\S*\s+\d+\s+\d+\s+(\S+)\s+(\S+)\s*(.*)$")
RE_USER = re.compile(r'\("([^"]+)",pid=(\d+)')


class NetProc:
    def __init__(self):
        self.lock = threading.Lock()
        self.prev = {}         # Verbindung → (sent, received, t)
        self.rates = []
        self.last_req = 0
        self.totals = {}       # Programm → [rx, tx] seit Start von Cleana
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self):
        while True:
            if time.time() - self.last_req < 30:
                try:
                    self._sample()
                except Exception:
                    pass
                time.sleep(2)
            else:
                time.sleep(1)

    def _sample(self):
        rc, out, _ = run(["ss", "-tinpH"], timeout=5)
        now = time.time()
        cur = {}
        lines = out.splitlines()
        i = 0
        while i < len(lines):
            head = lines[i]
            info = lines[i + 1] if i + 1 < len(lines) and lines[i + 1].startswith(("\t", " ")) else ""
            i += 2 if info else 1
            m = RE_HEAD.match(head.strip())
            if not m:
                continue
            u = RE_USER.search(head)
            if not u:
                continue
            name, pid = u.group(1), int(u.group(2))
            sent = re.search(r"bytes_sent:(\d+)", info) or re.search(r"bytes_acked:(\d+)", info)
            recv = re.search(r"bytes_received:(\d+)", info)
            key = (m.group(1), m.group(2))
            cur[key] = (name, pid, int(sent.group(1)) if sent else 0, int(recv.group(1)) if recv else 0)
        agg = {}
        for key, (name, pid, s, r) in cur.items():
            a = agg.setdefault(name, {"name": name, "pids": set(), "rx": 0.0, "tx": 0.0, "conns": 0})
            a["pids"].add(pid)
            a["conns"] += 1
            p = self.prev.get(key)
            if p:
                dt = max(0.5, now - p[2])
                drx, dtx = max(0, r - p[1]), max(0, s - p[0])
                a["rx"] += drx / dt
                a["tx"] += dtx / dt
                t = self.totals.setdefault(name, [0, 0])
                t[0] += drx
                t[1] += dtx
        self.prev = {k: (v[2], v[3], now) for k, v in cur.items()}
        rows = []
        for a in agg.values():
            a["pids"] = sorted(a["pids"])
            t = self.totals.get(a["name"], [0, 0])
            a["rxTotal"], a["txTotal"] = t
            rows.append(a)
        rows.sort(key=lambda a: -(a["rx"] + a["tx"]))
        with self.lock:
            self.rates = rows

    def get(self):
        self.last_req = time.time()
        with self.lock:
            return {"items": self.rates[:40], "note": "TCP-Verkehr deiner eigenen Programme (ohne Admin-Rechte messbar)."}
