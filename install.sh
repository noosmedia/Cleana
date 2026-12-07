#!/bin/bash
# Cleana ins Programmmenü eintragen (ohne Admin-Rechte).
#   ./install.sh           installieren
#   ./install.sh --remove  Menüeintrag wieder entfernen
set -e
DIR="$(cd "$(dirname "$0")" && pwd)"
APPS="$HOME/.local/share/applications"
ICONS="$HOME/.local/share/icons/hicolor/scalable/apps"
DESKTOP="$APPS/cleana.desktop"

if [ "$1" = "--remove" ]; then
  rm -f "$DESKTOP" "$ICONS/cleana.svg"
  update-desktop-database "$APPS" 2>/dev/null || true
  echo "Cleana-Menüeintrag entfernt. Deine Daten liegen weiter in ~/.local/share/cleana"
  exit 0
fi

# benötigte Pakete prüfen (nur Hinweis, nichts wird automatisch installiert)
python3 -c "import psutil" 2>/dev/null || echo "Hinweis: python3-psutil fehlt → sudo apt install python3-psutil"
python3 -c "import gi; gi.require_version('WebKit2','4.1')" 2>/dev/null || \
  echo "Hinweis: gir1.2-webkit2-4.1 fehlt → Cleana öffnet sich dann im Browser (oder: sudo apt install gir1.2-webkit2-4.1)"

mkdir -p "$APPS" "$ICONS"
cp "$DIR/assets/cleana.svg" "$ICONS/cleana.svg"
chmod +x "$DIR/cleana.py" "$DIR/cleana_app/root_helper.py"
cat > "$DESKTOP" <<DESK
[Desktop Entry]
Type=Application
Name=Cleana
GenericName=PC-Gesundheit
Comment=PC überwachen, bereinigen, reparieren und Programme restlos deinstallieren
Exec=/usr/bin/python3 "$DIR/cleana.py"
Icon=cleana
Terminal=false
Categories=System;Monitor;Utility;
Keywords=System;Bereinigung;Reparatur;Netzwerk;Speedtest;Deinstallieren;Monitor;
StartupWMClass=cleana
DESK
update-desktop-database "$APPS" 2>/dev/null || true
gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
echo "Cleana ist jetzt im Programmmenü unter „Systemverwaltung“ zu finden."
