#!/bin/bash
# AppImage bauen:  packaging/build_appimage.sh [VERSION]   → dist/Cleana-VERSION-x86_64.AppImage
# Nutzt Python 3 und GTK/WebKit des Systems; psutil liegt als Rückfall bei.
# Fehlt WebKit, öffnet sich Cleana über pywebview oder im Browser.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
VERSION="${1:-$(python3 -c "import sys; sys.path.insert(0,'$ROOT'); import cleana_app; print(cleana_app.__version__)")}"
OUT="$ROOT/dist"; WORK="$(mktemp -d)"; APPDIR="$WORK/Cleana.AppDir"; SHARE="$APPDIR/usr/share/cleana"
mkdir -p "$SHARE" "$OUT" "$APPDIR/usr/share/applications" "$APPDIR/usr/share/icons/hicolor/512x512/apps"
cp -r "$ROOT/cleana.py" "$ROOT/cleana_app" "$ROOT/web" "$ROOT/assets" "$SHARE/"
find "$SHARE" -name "__pycache__" -prune -exec rm -rf {} +
python3 - "$WORK/wheels" <<'PY'
import hashlib, json, sys, urllib.request, pathlib
dest = pathlib.Path(sys.argv[1]); dest.mkdir(parents=True, exist_ok=True)
info = json.load(urllib.request.urlopen("https://pypi.org/pypi/psutil/json", timeout=60))
files = [f for f in info["urls"] if "abi3" in f["filename"] and "manylinux" in f["filename"]
         and f["filename"].endswith("x86_64.whl")]
f = files[0]
data = urllib.request.urlopen(f["url"], timeout=120).read()
assert hashlib.sha256(data).hexdigest() == f["digests"]["sha256"], "Prüfsumme stimmt nicht"
(dest / f["filename"]).write_bytes(data)
print("psutil:", f["filename"])
PY
mkdir -p "$SHARE/vendor"
python3 -m zipfile -e "$WORK"/wheels/psutil-*.whl "$SHARE/vendor"
cat > "$APPDIR/AppRun" <<'RUN'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
for PY in /usr/bin/python3 python3; do
  if command -v "$PY" >/dev/null 2>&1; then exec "$PY" "$HERE/usr/share/cleana/cleana.py" "$@"; fi
done
echo "Cleana braucht Python 3 (z. B. sudo apt install python3)." >&2
exit 1
RUN
chmod 755 "$APPDIR/AppRun"
sed 's/^Exec=.*/Exec=cleana %U/' "$ROOT/packaging/cleana.desktop" > "$APPDIR/cleana.desktop"
cp "$APPDIR/cleana.desktop" "$APPDIR/usr/share/applications/"
cp "$ROOT/assets/cleana.png" "$APPDIR/cleana.png"
cp "$ROOT/assets/cleana.png" "$APPDIR/usr/share/icons/hicolor/512x512/apps/cleana.png"
ln -s cleana.png "$APPDIR/.DirIcon"
TOOL="${APPIMAGETOOL:-$WORK/appimagetool}"
if [ ! -x "$TOOL" ]; then
  curl -fsSL -o "$TOOL" https://github.com/AppImage/appimagetool/releases/download/continuous/appimagetool-x86_64.AppImage
  chmod +x "$TOOL"
fi
ARCH=x86_64 APPIMAGE_EXTRACT_AND_RUN=1 "$TOOL" --no-appstream "$APPDIR" "$OUT/Cleana-${VERSION}-x86_64.AppImage"
echo "Fertig: $OUT/Cleana-${VERSION}-x86_64.AppImage"
