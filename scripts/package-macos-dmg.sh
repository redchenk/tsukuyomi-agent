#!/usr/bin/env bash
set -euo pipefail

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "macOS DMG packaging requires macOS."
  exit 1
fi

if ! command -v hdiutil >/dev/null 2>&1; then
  echo "hdiutil is required to package the macOS DMG."
  exit 1
fi

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_NAME="$(cd "$ROOT_DIR" && node -e 'const fs = require("node:fs"); const c = JSON.parse(fs.readFileSync("src-tauri/tauri.conf.json", "utf8")); process.stdout.write(c.productName || "Tsukuyomi Space");')"
PACKAGE_NAME="$(cd "$ROOT_DIR" && node -e 'const fs = require("node:fs"); const p = JSON.parse(fs.readFileSync("package.json", "utf8")); process.stdout.write(p.name || "tsukuyomi-space-app");')"
VERSION="$(cd "$ROOT_DIR" && node -e 'const fs = require("node:fs"); const p = JSON.parse(fs.readFileSync("package.json", "utf8")); process.stdout.write(p.version || "0.0.0");')"

MACHINE_ARCH="$(uname -m)"
case "$MACHINE_ARCH" in
  arm64) BUNDLE_ARCH="aarch64" ;;
  x86_64) BUNDLE_ARCH="x64" ;;
  *) BUNDLE_ARCH="$MACHINE_ARCH" ;;
esac

APP_PATH="$ROOT_DIR/src-tauri/target/release/bundle/macos/${APP_NAME}.app"
DMG_DIR="$ROOT_DIR/src-tauri/target/release/bundle/dmg"
DMG_PATH="$DMG_DIR/${APP_NAME}_${VERSION}_${BUNDLE_ARCH}.dmg"
ARTIFACT_DIR="$ROOT_DIR/artifacts"
ARTIFACT_PATH="$ARTIFACT_DIR/${PACKAGE_NAME}-${VERSION}-macos-${BUNDLE_ARCH}-drag-install.dmg"

if [[ ! -d "$APP_PATH" ]]; then
  echo "Missing app bundle: $APP_PATH"
  echo "Run: npm run desktop:build:mac-dmg"
  exit 1
fi

TMP_BASE="${TMPDIR:-/tmp}"
STAGE_PARENT="$(mktemp -d "${TMP_BASE%/}/tsukuyomi-dmg.XXXXXX")"
STAGE_DIR="$STAGE_PARENT/${APP_NAME}"

cleanup() {
  rm -rf "$STAGE_PARENT"
}
trap cleanup EXIT

mkdir -p "$STAGE_DIR" "$DMG_DIR" "$ARTIFACT_DIR"
ditto --norsrc --noextattr --noqtn --noacl --nopersistRootless "$APP_PATH" "$STAGE_DIR/${APP_NAME}.app"
ln -s /Applications "$STAGE_DIR/Applications"

hdiutil create \
  -volname "$APP_NAME" \
  -srcfolder "$STAGE_DIR" \
  -fs HFS+ \
  -format UDZO \
  -ov \
  "$DMG_PATH"

cp "$DMG_PATH" "$ARTIFACT_PATH"

echo "Created drag-to-Applications DMG:"
echo "  $DMG_PATH"
echo "  $ARTIFACT_PATH"
