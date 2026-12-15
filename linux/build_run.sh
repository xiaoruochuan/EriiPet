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
#   ./EriiPet-Linux.run --toggle         Show / hide
#   ./EriiPet-Linux.run --bring-to-front Reset position to bottom-right
#   ./EriiPet-Linux.run --quit           Gracefully quit
#   ./EriiPet-Linux.run --status         Print running status JSON
set -euo pipefail

CACHE_BASE="\${XDG_CACHE_HOME:-\$HOME/.cache}/eriipet"
APP_DIR="\$CACHE_BASE/bundle-$HASH"

if [ ! -f "\$APP_DIR/main.py" ]; then
  mkdir -p "\$APP_DIR"
  ARCHIVE_LINE=\$(awk '/^__ERIIPET_ARCHIVE_BELOW__$/ {print NR + 1; exit 0;}' "\$0")
  tail -n +"\$ARCHIVE_LINE" "\$0" | tar -xz -C "\$APP_DIR"
fi

exec python3 "\$APP_DIR/main.py" "\$@"
__ERIIPET_ARCHIVE_BELOW__
EOF

cat "$TAR_TMP" >> "$OUT_FILE"
chmod +x "$OUT_FILE"
echo "Built $OUT_FILE ($(du -h "$OUT_FILE" | cut -f1))"
