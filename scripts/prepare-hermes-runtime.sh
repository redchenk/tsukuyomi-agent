#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
VENDOR_DIR="$ROOT_DIR/vendor/hermes-agent"
INSTALL_DIR="$VENDOR_DIR/install"
RUNTIME_DIR="$VENDOR_DIR/runtime"
BIN_DIR="$RUNTIME_DIR/bin"
INSTALL_SCRIPT="$VENDOR_DIR/install-hermes.sh"

mkdir -p "$INSTALL_DIR" "$BIN_DIR"
curl -fsSL "https://raw.githubusercontent.com/NousResearch/hermes-agent/main/scripts/install.sh" -o "$INSTALL_SCRIPT"
HERMES_HOME="$INSTALL_DIR/home" sh "$INSTALL_SCRIPT" --dir "$INSTALL_DIR/app" --hermes-home "$INSTALL_DIR/home" --skip-setup

rm -rf "$RUNTIME_DIR"
mkdir -p "$RUNTIME_DIR"

if [[ -d "$INSTALL_DIR/app" ]]; then
  ditto "$INSTALL_DIR/app" "$RUNTIME_DIR"
elif command -v hermes >/dev/null 2>&1; then
  mkdir -p "$BIN_DIR"
  cp "$(command -v hermes)" "$BIN_DIR/hermes"
  chmod +x "$BIN_DIR/hermes"
else
  echo "Hermes installed, but no hermes launcher was found."
  exit 1
fi

if [[ -x "$RUNTIME_DIR/venv/bin/python" ]]; then
  PYTHON_REAL="$(cd "$(dirname "$RUNTIME_DIR/venv/bin/python")" && pwd -P)/$(basename "$(readlink "$RUNTIME_DIR/venv/bin/python" || printf 'python')")"
  PYTHON_REAL="$(python3 -c 'import os,sys; print(os.path.realpath(sys.argv[1]))' "$RUNTIME_DIR/venv/bin/python")"
  PYTHON_PREFIX="$(dirname "$(dirname "$PYTHON_REAL")")"
  if [[ -d "$PYTHON_PREFIX/lib/python3.11" ]]; then
    mkdir -p "$RUNTIME_DIR/python"
    ditto "$PYTHON_PREFIX" "$RUNTIME_DIR/python"
    rm -f "$RUNTIME_DIR/venv/bin/python" "$RUNTIME_DIR/venv/bin/python3" "$RUNTIME_DIR/venv/bin/python3.11"
    ln -s "../../python/bin/python3.11" "$RUNTIME_DIR/venv/bin/python"
    ln -s "python" "$RUNTIME_DIR/venv/bin/python3"
    ln -s "python" "$RUNTIME_DIR/venv/bin/python3.11"
    python3 - "$RUNTIME_DIR/venv/pyvenv.cfg" <<'PY'
from pathlib import Path
import sys

path = Path(sys.argv[1])
lines = path.read_text().splitlines()
next_lines = []
seen_home = False
for line in lines:
    if line.startswith("home = "):
        next_lines.append("home = ../../python/bin")
        seen_home = True
    else:
        next_lines.append(line)
if not seen_home:
    next_lines.insert(0, "home = ../../python/bin")
path.write_text("\n".join(next_lines) + "\n")
PY
  else
    echo "Warning: could not locate CPython runtime for $PYTHON_REAL; Hermes may require Python on the target machine."
  fi
fi

if [[ -x "$RUNTIME_DIR/venv/bin/hermes" && ! -e "$RUNTIME_DIR/hermes" ]]; then
  ln -s "venv/bin/hermes" "$RUNTIME_DIR/hermes"
fi

rm -rf \
  "$RUNTIME_DIR/.git" \
  "$RUNTIME_DIR/.github" \
  "$RUNTIME_DIR/.plans" \
  "$RUNTIME_DIR/datagen-config-examples" \
  "$RUNTIME_DIR/docs" \
  "$RUNTIME_DIR/tests" \
  "$RUNTIME_DIR/website"
find "$RUNTIME_DIR" -type d -name "__pycache__" -prune -exec rm -rf {} +
find "$RUNTIME_DIR" -type f \( -name "*.pyc" -o -name "*.pyo" \) -delete

echo "Prepared bundled Hermes runtime at $RUNTIME_DIR"
