"""Netzwerk: Schnittstellen, WLAN, Verbindungen, Geräte, öffentliche IP, Speedtest."""
import collections
import re
import socket
import ssl
import statistics
import threading
import time
import urllib.request

import psutil

from .util import load_json, read_file, run, save_json, which

UA = "Cleana/1.0"
SPEED_HOST = "https://speed.cloudflare.com"


def interfaces():
    stats = psutil.net_if_stats()
    addrs = psutil.net_if_addrs()
    io = psutil.net_io_counters(pernic=True)
    out = []
    for name, st in stats.items():
        if name == "lo":
            continue
        a4, a6, mac = [], [], None
        for a in addrs.get(name, []):
            if a.family == socket.AF_INET:
                a4.append({"addr": a.address, "mask": a.netmask})
            elif a.family == socket.AF_INET6:
                a6.append(a.address.split("%")[0])
            elif a.family == psutil.AF_LINK:
                mac = a.address
        kind = "WLAN" if name.startswith(("wl", "wlan")) or read_file(f"/sys/class/net/{name}/wireless") != "" \
            else "Ethernet" if name.startswith(("en", "eth")) else "Virtuell" if name.startswith(("docker", "veth", "br-", "virbr", "tun", "tap", "wg", "tailscale", "zt")) else "Sonstige"
        if read_file(f"/sys/class/net/{name}/phy80211/name"):
            kind = "WLAN"
        c = io.get(name)
        out.append({"name": name, "up": st.isup, "speed": st.speed, "mtu": st.mtu, "duplex": {2: "Voll", 1: "Halb"}.get(int(st.duplex), "–"),
                    "ipv4": a4, "ipv6": a6, "mac": mac, "kind": kind,
                    "rx": c.bytes_recv if c else 0, "tx": c.bytes_sent if c else 0,
                    "errin": c.errin if c else 0, "errout": c.errout if c else 0,
                    "dropin": c.dropin if c else 0, "dropout": c.dropout if c else 0})
    out.sort(key=lambda i: (not i["up"], i["kind"] == "Virtuell", i["name"]))
    return out


def gateway():
    rc, out, _ = run(["ip", "-4", "route", "show", "default"], timeout=5)
    m = re.search(r"default via (\S+) dev (\S+)", out)
    return {"ip": m.group(1), "dev": m.group(2)} if m else None


def dns_servers():
    servers = []
    rc, out, _ = run(["resolvectl", "dns"], timeout=5)
    for line in out.splitlines():
        if ":" in line and "Global" not in line:
            for s in line.split(":", 1)[1].split():
                if s not in servers:
                    servers.append(s)
    if not servers:
        for line in read_file("/etc/resolv.conf").splitlines():
            if line.startswith("nameserver"):
                servers.append(line.split()[1])
    return servers


def wifi():
    if not which("nmcli"):
        return None
    rc, out, _ = run(["nmcli", "-t", "-f", "ACTIVE,SSID,SIGNAL,FREQ,RATE,SECURITY,CHAN", "dev", "wifi", "list", "--rescan", "no"], timeout=8)
    nets = []
    active = None
    for line in out.splitlines():
        p = re.split(r"(?<!\\):", line)
        if len(p) >= 7:
            n = {"active": p[0] == "yes", "ssid": p[1].replace("\\:", ":"), "signal": int(p[2] or 0),
                 "freq": p[3], "rate": p[4], "security": p[5], "chan": p[6]}
            nets.append(n)
            if n["active"]:
                active = n
    if not nets:
        return None
    nets.sort(key=lambda n: -n["signal"])
    return {"active": active, "networks": nets[:25]}


def connections():
    items = []
    names = {}
    counts = collections.Counter()
    try:
        conns = psutil.net_connections(kind="inet")
    except Exception:
        conns = []
    for c in conns:
        pname = None
        if c.pid:
            if c.pid not in names:
                try:
                    names[c.pid] = psutil.Process(c.pid).name()
                except Exception:
                    names[c.pid] = None
            pname = names[c.pid]
        if c.status == "ESTABLISHED" and pname:
            counts[pname] += 1
        items.append({"proto": "TCP" if c.type == socket.SOCK_STREAM else "UDP",
                      "local": f"{c.laddr.ip}:{c.laddr.port}" if c.laddr else "",
                      "remote": f"{c.raddr.ip}:{c.raddr.port}" if c.raddr else "",
                      "status": c.status, "pid": c.pid, "proc": pname})
    listening = [i for i in items if i["status"] == "LISTEN" or (i["proto"] == "UDP" and not i["remote"])]
    established = [i for i in items if i["status"] == "ESTABLISHED"]
    return {"established": established[:300], "listening": listening[:200],
            "byProcess": [{"proc": k, "count": v} for k, v in counts.most_common(12)],
            "total": len(items)}


def neighbors():
    rc, out, _ = run(["ip", "neigh", "show"], timeout=5)
    items = []
    for line in out.splitlines():
        m = re.match(r"(\S+) dev (\S+)(?: lladdr (\S+))? .*?(\S+)$", line.strip())
        if m and m.group(3) and ":" not in m.group(1)[:5]:
            ip = m.group(1)
            items.append({"ip": ip, "dev": m.group(2), "mac": m.group(3), "state": m.group(4), "name": None})
    # Namen auflösen (kurz, parallel)
    def resolve(it):
        try:
            socket.setdefaulttimeout(1.0)
            it["name"] = socket.gethostbyaddr(it["ip"])[0]
        except Exception:
            pass
    th = [threading.Thread(target=resolve, args=(i,), daemon=True) for i in items[:40]]
    [t.start() for t in th]
    [t.join(1.5) for t in th]
    socket.setdefaulttimeout(None)
    return items


def ping(host, count=4):
    rc, out, _ = run(["ping", "-c", str(count), "-i", "0.2", "-W", "2", host], timeout=count * 3 + 5)
    m = re.search(r"= ([\d.]+)/([\d.]+)/([\d.]+)/([\d.]+) ms", out)
    loss = re.search(r"([\d.]+)% packet loss", out)
    return {"host": host, "ok": bool(m), "min": float(m.group(1)) if m else None, "avg": float(m.group(2)) if m else None,
            "max": float(m.group(3)) if m else None, "jitter": float(m.group(4)) if m else None,
            "loss": float(loss.group(1)) if loss else 100.0}


def dns_time(name="example.com"):
    t = time.time()
    try:
        socket.getaddrinfo(name, 443)
        return round((time.time() - t) * 1000, 1)
    except Exception:
        return None


_public_cache = (0, None)


def public_info(force=False):
    global _public_cache
    if not force and _public_cache[1] and time.time() - _public_cache[0] < 600:
        return _public_cache[1]
    info = {}
    try:
        req = urllib.request.Request("https://1.1.1.1/cdn-cgi/trace", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=6) as r:
            for line in r.read().decode().splitlines():
                if "=" in line:
                    k, v = line.split("=", 1)
                    info[k] = v
    except Exception as ex:
        return {"error": str(ex)}
    res = {"ip": info.get("ip"), "country": info.get("loc"), "colo": info.get("colo"), "warp": info.get("warp"),
           "tls": info.get("tls"), "http": info.get("http")}
    try:
        req = urllib.request.Request("https://api6.ipify.org", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=4) as r:
            v6 = r.read().decode().strip()
            res["ipv6"] = v6 if ":" in v6 else None
    except Exception:
        res["ipv6"] = None
    _public_cache = (time.time(), res)
    return res


def overview():
    gw = gateway()
    return {"interfaces": interfaces(), "gateway": gw, "dns": dns_servers(), "wifi": wifi(),
            "hostname": socket.gethostname()}


def diagnose():
    gw = gateway()
    res = {"gateway": ping(gw["ip"], 4) if gw else None, "internet": ping("1.1.1.1", 4),
           "google": ping("8.8.8.8", 4), "dnsMs": dns_time("cloudflare.com")}
    return res


# ---------------------------------------------------------------- Speedtest

def _ctx():
    return ssl.create_default_context()


def speedtest(job):
    """Misst Latenz, Download und Upload gegen speed.cloudflare.com."""
    hist = load_json("speedtests.json", [])
    job.line("Messe Latenz …")
    job.progress = 0.02
    pg = ping("speed.cloudflare.com", 10)
    if pg["ok"]:
        latency, jitter = pg["avg"], pg["jitter"]
    else:
        # Ausweichlösung: Antwortzeit per HTTP über eine wiederverwendete Verbindung
        import http.client
        lat = []
        try:
            conn = http.client.HTTPSConnection("speed.cloudflare.com", timeout=5, context=_ctx())
            for i in range(10):
                t = time.perf_counter()
                conn.request("GET", "/__down?bytes=0", headers={"User-Agent": UA})
                conn.getresponse().read()
                lat.append((time.perf_counter() - t) * 1000)
            conn.close()
        except Exception as ex:
            job.line(f"Latenzmessung fehlgeschlagen: {ex}")
        if not lat:
            job.status = "error"
            job.line("Keine Verbindung zum Messserver.")
            return None
        latency = statistics.median(lat[1:] or lat)
        jitter = statistics.mean([abs(a - b) for a, b in zip(lat, lat[1:])]) if len(lat) > 1 else 0
    job.progress = 0.1
    job.result = {"phase": "download", "latency": round(latency, 1), "jitter": round(jitter, 1), "live": 0}
    job.line(f"Latenz {latency:.1f} ms, Jitter {jitter:.1f} ms")

    def transfer(direction, duration=10.0, streams=6):
        total = [0]
        stop = time.time() + duration
        lock = threading.Lock()
        payload = b"0" * (2 * 1024 * 1024)

        def worker():
            while time.time() < stop:
                try:
                    if direction == "down":
                        req = urllib.request.Request(f"{SPEED_HOST}/__down?bytes=50000000", headers={"User-Agent": UA})
                        with urllib.request.urlopen(req, timeout=15, context=_ctx()) as r:
                            while time.time() < stop:
                                chunk = r.read(65536)
                                if not chunk:
                                    break
                                with lock:
                                    total[0] += len(chunk)
                    else:
                        req = urllib.request.Request(f"{SPEED_HOST}/__up", data=payload, method="POST",
                                                     headers={"User-Agent": UA, "Content-Type": "application/octet-stream"})
                        with urllib.request.urlopen(req, timeout=15, context=_ctx()) as r:
                            r.read()
                        with lock:
                            total[0] += len(payload)
                except Exception:
                    time.sleep(0.2)

        threads = [threading.Thread(target=worker, daemon=True) for _ in range(streams)]
        t0 = time.time()
        [t.start() for t in threads]
        samples = []
        last_b, last_t = 0, t0
        base = 0.1 if direction == "down" else 0.55
        while time.time() < stop:
            time.sleep(0.25)
            now = time.time()
            with lock:
                b = total[0]
            inst = (b - last_b) * 8 / max(0.001, now - last_t) / 1e6
            last_b, last_t = b, now
            if now - t0 > 1.5:  # Anlaufphase ignorieren
                samples.append(inst)
            job.result["live"] = round(inst, 1)
            job.result.setdefault("curve_" + direction, []).append(round(inst, 1))
            job.progress = base + 0.45 * min(1, (now - t0) / duration)
        [t.join(2) for t in threads]
        if not samples:
            return 0.0
        samples.sort()
        # obere 70 % mitteln (wie gängige Messdienste)
        top = samples[int(len(samples) * 0.3):] or samples
        return statistics.mean(top)

    job.line("Messe Download …")
    down = transfer("down")
    job.result["download"] = round(down, 1)
    job.line(f"Download {down:.1f} Mbit/s")
    job.result["phase"] = "upload"
    job.line("Messe Upload …")
    up = transfer("up", duration=8.0, streams=4)
    job.result["upload"] = round(up, 1)
    job.line(f"Upload {up:.1f} Mbit/s")
    job.result["phase"] = "done"
    entry = {"t": time.time(), "latency": round(latency, 1), "jitter": round(jitter, 1),
             "download": round(down, 1), "upload": round(up, 1)}
    hist.append(entry)
    save_json("speedtests.json", hist[-100:])
    job.result["entry"] = entry
    return job.result


def speed_history():
    return load_json("speedtests.json", [])
