#!/bin/bash
# deb-Paket bauen:  packaging/build_deb.sh [VERSION]   → dist/cleana_VERSION_all.deb
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${1:-$(python3 -c "import sys; sys.path.insert(0,'$ROOT'); import cleana_app; print(cleana_app.__version__)")}"
OUT="$ROOT/dist"; PKG="$(mktemp -d)/cleana_${VERSION}_all"
mkdir -p "$PKG/DEBIAN" "$PKG/opt/cleana" "$PKG/usr/bin" "$PKG/usr/share/applications" \
         "$PKG/usr/share/icons/hicolor/scalable/apps" "$PKG/usr/share/icons/hicolor/512x512/apps" "$OUT"
cp -r "$ROOT/cleana.py" "$ROOT/cleana_app" "$ROOT/web" "$ROOT/assets" "$PKG/opt/cleana/"
find "$PKG/opt/cleana" -name "__pycache__" -prune -exec rm -rf {} +
chmod 755 "$PKG/opt/cleana/cleana.py" "$PKG/opt/cleana/cleana_app/root_helper.py"
printf '#!/bin/sh\nexec /usr/bin/python3 /opt/cleana/cleana.py "$@"\n' > "$PKG/usr/bin/cleana"
chmod 755 "$PKG/usr/bin/cleana"
cp "$ROOT/packaging/cleana.desktop" "$PKG/usr/share/applications/cleana.desktop"
cp "$ROOT/assets/cleana.svg" "$PKG/usr/share/icons/hicolor/scalable/apps/cleana.svg"
cp "$ROOT/assets/cleana.png" "$PKG/usr/share/icons/hicolor/512x512/apps/cleana.png"
SIZE=$(du -sk "$PKG" | cut -f1)
cat > "$PKG/DEBIAN/control" <<CTRL
Package: cleana
Version: $VERSION
Section: utils
Priority: optional
Architecture: all
Installed-Size: $SIZE
Depends: python3 (>= 3.10), python3-psutil, python3-gi, gir1.2-gtk-3.0, gir1.2-webkit2-4.1, pkexec | policykit-1
Recommends: gir1.2-ayatanaappindicator3-0.1, smartmontools, lm-sensors
Maintainer: noosmedia <noosmedia@users.noreply.github.com>
Description: PC-Gesundheit, Bereinigung, Reparatur und Netzwerk
 Cleana überwacht CPU, Speicher, Laufwerke, Temperaturen und Netzwerk,
 bereinigt das System, führt Reparaturen aus und deinstalliert Programme restlos.
CTRL
cat > "$PKG/DEBIAN/postinst" <<'POST'
#!/bin/sh
set -e
command -v update-desktop-database >/dev/null && update-desktop-database -q /usr/share/applications || true
command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -q -t -f /usr/share/icons/hicolor || true
POST
cp "$PKG/DEBIAN/postinst" "$PKG/DEBIAN/postrm"
chmod 755 "$PKG/DEBIAN/postinst" "$PKG/DEBIAN/postrm"
fakeroot dpkg-deb --build -Zxz "$PKG" "$OUT/cleana_${VERSION}_all.deb"
echo "Fertig: $OUT/cleana_${VERSION}_all.deb"
