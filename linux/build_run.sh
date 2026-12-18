#!/usr/bin/env bash
# Build self-contained single-file Linux desktop pet: dist/EriiPet-Linux.run
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT_FILE="$ROOT/dist/EriiPet-Linux.run"
STAGE="$(mktemp -d)"
TAR_TMP="$(mktemp)"
trap 'rm -rf "$STAGE" "$TAR_TMP"' EXIT

mkdir -p "$ROOT/dist"
cp "$ROOT/linux/main.py" "$STAGE/main.py"
cp "$ROOT/assets/icon.png" "$STAGE/icon.png"
cp -a "$ROOT/web" "$STAGE/web"

tar -C "$STAGE" -czf "$TAR_TMP" main.py icon.png web
HASH=$(sha256sum "$TAR_TMP" | cut -c1-12)

cat > "$OUT_FILE" <<EOF
#!/usr/bin/env bash
# EriiPet (上杉绘梨衣桌宠) — Single-File Self-Contained Linux Desktop Pet
# Usage:
#   ./EriiPet-Linux.run                  Launch desktop pet
#   ./EriiPet-Linux.run --install        Create application menu shortcut
#   ./EriiPet-Linux.run --settings       Open Settings & Wardrobe window
#   ./EriiPet-Linux.run --skin <id>      Switch skin (default|xiyue|summer)
#   ./EriiPet-Linux.run --action <id>    Play interaction animation
#   ./EriiPet-Linux.run --feed <id>      Feed snack (takoyaki|daifuku|milk)
#   ./EriiPet-Linux.run --scale <0.6-1.6> Resize desktop pet
#   ./EriiPet-Linux.run --dock <side>    Dock/undock edge (left|right|none)
#   ./EriiPet-Linux.run --toggle         Show / hide
#   ./EriiPet-Linux.run --bring-to-front Reset position to bottom-right
#   ./EriiPet-Linux.run --quit           Gracefully quit
#   ./EriiPet-Linux.run --status         Print running status JSON
set -euo pipefail

CACHE_BASE="\${XDG_CACHE_HOME:-\$HOME/.cache}/eriipet"
APP_DIR="\$CACHE_BASE/bundle-$HASH"
SELF_ABS="\$(cd "\$(dirname "\$0")" && pwd)/\$(basename "\$0")"
export ERIIPET_SELF="\$SELF_ABS"

if [ ! -f "\$APP_DIR/main.py" ]; then
  mkdir -p "\$APP_DIR"
  ARCHIVE_LINE=\$(awk '/^__ERIIPET_ARCHIVE_BELOW__$/ {print NR + 1; exit 0;}' "\$0")
  tail -n +"\$ARCHIVE_LINE" "\$0" | tar -xz -C "\$APP_DIR"
fi

if [ "\${1:-}" = "--install" ]; then
  APPS_DIR="\${XDG_DATA_HOME:-\$HOME/.local/share}/applications"
  ICON_DIR="\${XDG_DATA_HOME:-\$HOME/.local/share}/icons/hicolor/128x128/apps"
  mkdir -p "\$APPS_DIR" "\$ICON_DIR"
  cp "\$APP_DIR/icon.png" "\$ICON_DIR/eriipet.png"
  cat > "\$APPS_DIR/eriipet.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=上杉绘梨衣桌宠
Comment=EriiPet Desktop Pet
Exec="\$SELF_ABS"
Icon=eriipet
Terminal=false
Categories=Utility;
StartupNotify=false
DESKTOP
  chmod +x "\$APPS_DIR/eriipet.desktop"
  echo "已创建应用菜单快捷方式：\$APPS_DIR/eriipet.desktop"
  echo "现在可以直接在系统应用菜单搜索「上杉绘梨衣桌宠」点击打开！"
  exit 0
fi

exec python3 "\$APP_DIR/main.py" "\$@"
__ERIIPET_ARCHIVE_BELOW__
EOF

cat "$TAR_TMP" >> "$OUT_FILE"
chmod +x "$OUT_FILE"
echo "Built $OUT_FILE ($(du -h "$OUT_FILE" | cut -f1))"
