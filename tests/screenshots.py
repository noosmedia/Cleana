"""Bildschirmfotos aller Cleana-Seiten (Playwright, echter Browser, echte Wartezeit).

    python tests/screenshots.py --url URL --channel msedge|chrome --out ORDNER
"""
import argparse
import sys
from pathlib import Path

PAGES = ["dashboard", "performance", "health", "processes", "storage", "diskmap", "files", "startup",
         "logs", "tips", "network", "speed", "clean", "repair", "programs", "history", "security", "settings"]


def main():
    from playwright.sync_api import sync_playwright
    ap = argparse.ArgumentParser()
    ap.add_argument("--url", required=True)
    ap.add_argument("--channel", default="chrome")
    ap.add_argument("--out", required=True)
    ap.add_argument("--wait", type=int, default=6000)
    a = ap.parse_args()
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    errors = []
    with sync_playwright() as p:
        browser = p.chromium.launch(channel=a.channel)
        page = browser.new_page(viewport={"width": 1440, "height": 920})
        page.on("pageerror", lambda e: errors.append(f"{page.url.split('#')[-1]}: {e}"))
        page.goto(a.url + "#dashboard")
        for name in PAGES:
            page.evaluate(f"location.hash = '#{name}'")
            page.wait_for_timeout(a.wait)
            page.screenshot(path=str(out / f"{name}.png"))
            print("OK    " + name, flush=True)
        browser.close()
    (out / "js-fehler.txt").write_text("\n".join(errors) or "keine", encoding="utf-8")
    print("JavaScript-Fehler:", len(errors))
    for e in errors:
        print("  " + e[:200])
    sys.exit(0)


if __name__ == "__main__":
    main()
