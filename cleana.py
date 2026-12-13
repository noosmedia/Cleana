#!/usr/bin/env python3
"""Cleana starten.

    ./cleana.py            eigenes App-Fenster (Linux: GTK/WebKit, Windows: WebView2, macOS: WebKit)
    ./cleana.py --tray     nur im Hintergrund starten (Symbol neben der Uhr, Fenster bei Klick)
    ./cleana.py --browser  in Chrome/Chromium als App-Fenster öffnen
    ./cleana.py --server   nur Server starten und Adresse ausgeben
"""
import argparse
import shutil
import signal
import subprocess
import sys
import time
from pathlib import Path

BASE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))
sys.path.insert(0, str(BASE))
# Mitgelieferte Bibliotheken (AppImage) nur als Rückfall hinter den Systempaketen
_VENDOR = BASE / "vendor"
if _VENDOR.is_dir():
    sys.path.append(str(_VENDOR))

ICON = str(BASE / "assets" / "cleana.svg")


def open_browser(url):
    for b in ("google-chrome", "chromium", "chromium-browser", "brave-browser", "microsoft-edge"):
        if shutil.which(b):
            prof = Path.home() / ".local" / "share" / "cleana" / "browser-profile"
            subprocess.Popen([b, f"--app={url}", f"--user-data-dir={prof}", "--window-size=1440,920",
                              "--class=Cleana"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).wait()
            return True
    import webbrowser
    webbrowser.open(url)
    while True:
        time.sleep(3600)


def run_gtk(start_hidden):
    import gi
    gi.require_version("Gtk", "3.0")
    gi.require_version("Gdk", "3.0")
    gi.require_version("WebKit2", "4.1")
    from gi.repository import Gdk, Gio, GLib, Gtk, WebKit2

    Indicator = None
    try:
        gi.require_version("AyatanaAppIndicator3", "0.1")
        from gi.repository import AyatanaAppIndicator3 as Indicator
    except (ValueError, ImportError):
        Indicator = None

    app = Gtk.Application(application_id="de.noosmedia.cleana", flags=Gio.ApplicationFlags.FLAGS_NONE)
    app.register(None)
    if app.get_is_remote():
        # Cleana läuft schon → vorhandenes Fenster nach vorne holen
        if not start_hidden:
            app.activate()
        return 0

    from cleana_app import server, settings
    srv, url = server.start(0)
    state = {"win": None, "quitting": False}

    def build_window():
        GLib.set_application_name("Cleana")
        win = Gtk.ApplicationWindow(application=app, title="Cleana")
        win.set_default_size(1440, 920)
        win.set_size_request(900, 620)
        try:
            win.set_icon_from_file(ICON)
        except Exception:
            pass
        ws = WebKit2.Settings()
        ws.set_enable_developer_extras("--dev" in sys.argv)
        ws.set_hardware_acceleration_policy(WebKit2.HardwareAccelerationPolicy.ALWAYS)
        ws.set_enable_smooth_scrolling(True)
        ws.set_enable_fullscreen(True)
        ws.set_javascript_can_access_clipboard(True)
        view = WebKit2.WebView.new_with_settings(ws)
        prefs = settings.get()
        view.set_zoom_level(prefs["zoomPercent"] / 100)
        manager = view.get_user_content_manager()

        def on_zoom(_manager, result):
            value = result.get_js_value()
            if value.is_number():
                view.set_zoom_level(settings.zoom_percent(value.to_int32()) / 100)

        manager.connect("script-message-received::cleanaZoom", on_zoom)
        manager.register_script_message_handler("cleanaZoom")
        background = Gdk.RGBA()
        background.parse("#f4f6fb" if prefs["theme"] == "light" else "#0a0e18")
        view.set_background_color(background)

        def on_policy(v, decision, dtype):
            if dtype == WebKit2.PolicyDecisionType.NAVIGATION_ACTION:
                uri = decision.get_navigation_action().get_request().get_uri()
                if not uri.startswith("http://127.0.0.1"):
                    Gtk.show_uri_on_window(win, uri, Gtk.get_current_event_time())
                    decision.ignore()
                    return True
            return False

        view.connect("decide-policy", on_policy)
        # Standard-Kontextmenü von WebKit unterdrücken – Cleana zeigt ein eigenes (außer im Entwicklermodus)
        view.connect("context-menu", lambda *a: "--dev" not in sys.argv)

        def on_delete(w, ev):
            st = settings.get()["tray"]
            if Indicator and st.get("enabled", True) and st.get("closeToTray", True) and not state["quitting"]:
                w.hide()
                return True     # Fenster nur verstecken – Wächter läuft weiter
            return False

        win.connect("delete-event", on_delete)
        view.load_uri(url)
        win.add(view)
        state["win"] = win
        return win

    def show_window(*_):
        if state["win"] is None:
            build_window()
        state["win"].show_all()
        state["win"].present()

    def quit_all(*_):
        state["quitting"] = True
        app.quit()

    def on_activate(*_):
        if state.pop("skip_first", False):
            return          # Start mit --tray: Fenster erst bei Klick aufs Symbol
        show_window()

    app.connect("activate", on_activate)

    # ---------------------------------------------- Symbol neben der Uhr
    if Indicator and settings.get()["tray"].get("enabled", True):
        ind = Indicator.Indicator.new("cleana", ICON, Indicator.IndicatorCategory.SYSTEM_SERVICES)
        ind.set_status(Indicator.IndicatorStatus.ACTIVE)
        ind.set_title("Cleana")
        menu = Gtk.Menu()
        status_item = Gtk.MenuItem(label="Cleana – wird geprüft …")
        status_item.set_sensitive(False)
        live_item = Gtk.MenuItem(label="")
        live_item.set_sensitive(False)

        def item(label, cb):
            mi = Gtk.MenuItem(label=label)
            mi.connect("activate", cb)
            menu.append(mi)
            return mi

        menu.append(status_item)
        menu.append(live_item)
        menu.append(Gtk.SeparatorMenuItem())
        open_item = item("Cleana öffnen", show_window)
        item("Speedtest starten", lambda *_: server.guard.run_speedtest_bg())
        item("Gesundheitsbericht (PDF) erstellen", lambda *_: server.jobs.start("Bericht", server.report.create, server.sampler, server.insights, server.hist))
        menu.append(Gtk.SeparatorMenuItem())
        item("Beenden", quit_all)
        menu.show_all()
        ind.set_menu(menu)
        ind.set_secondary_activate_target(open_item)

        def refresh_status():
            try:
                o = server.api_get("/api/overview", {})
                h = o["health"]
                status_item.set_label(f"Gesundheit: {h['score']} / 100 · {h['label']}" if not o.get("pending") else "Gesundheit: wird geprüft …")
                s = server.sampler.snapshot()
                t = f" · {s['cpuTemp']:.0f} °C" if s.get("cpuTemp") else ""
                live_item.set_label(f"CPU {s.get('cpu', 0):.0f} %{t} · RAM {s.get('mem', 0):.0f} %")
            except Exception:
                pass
            return True

        GLib.timeout_add_seconds(5, refresh_status)
        GLib.timeout_add_seconds(2, lambda: (refresh_status(), False)[1])
        state["ind"] = ind

    app.hold()   # weiterlaufen, auch wenn das Fenster versteckt ist
    if start_hidden and Indicator and settings.get()["tray"].get("enabled", True):
        state["skip_first"] = True
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    return app.run([sys.argv[0]])


def run_webview(start_hidden):
    """App-Fenster über pywebview (Windows: Edge WebView2, macOS: WebKit)."""
    import webview
    from cleana_app import server, settings
    from cleana_app.util import DATA_DIR
    srv, url = server.start(0)
    prefs = settings.get()
    webview.create_window("Cleana", url, width=1440, height=920, min_size=(900, 620),
                          background_color="#f4f6fb" if prefs["theme"] == "light" else "#0a0e18",
                          text_select=True)
    webview.start(debug="--dev" in sys.argv, private_mode=False, storage_path=str(DATA_DIR / "webview"))
    return 0


def main():
    if sys.stderr is None or sys.stdout is None:
        # gebautes Windows-Programm ohne Konsole: Meldungen in eine Logdatei schreiben
        from cleana_app.util import DATA_DIR
        log = open(DATA_DIR / "cleana.log", "a", encoding="utf-8", buffering=1)
        sys.stdout = sys.stdout or log
        sys.stderr = sys.stderr or log
    ap = argparse.ArgumentParser(description="Cleana – PC-Gesundheit")
    ap.add_argument("--browser", action="store_true")
    ap.add_argument("--server", action="store_true")
    ap.add_argument("--tray", action="store_true")
    ap.add_argument("--dev", action="store_true")
    ap.add_argument("--port", type=int, default=0)
    a = ap.parse_args()
    if a.server or a.browser:
        from cleana_app import server
        srv, url = server.start(a.port)
        if a.server:
            print(url, flush=True)
            try:
                while True:
                    time.sleep(3600)
            except KeyboardInterrupt:
                return
        open_browser(url)
        return
    from cleana_app.util import IS_LINUX
    if IS_LINUX:
        try:
            sys.exit(run_gtk(a.tray))
        except (ImportError, ValueError) as ex:
            print(f"GTK/WebKit nicht verfügbar ({ex}) – versuche pywebview.", file=sys.stderr)
    try:
        sys.exit(run_webview(a.tray))
    except ImportError as ex:
        print(f"pywebview nicht verfügbar ({ex}) – öffne im Browser.", file=sys.stderr)
    from cleana_app import server
    srv, url = server.start(a.port)
    open_browser(url)

if __name__ == "__main__":
    main()
