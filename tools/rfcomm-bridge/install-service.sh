#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/../.." && pwd)"
UNIT_DIR="$HOME/.config/systemd/user"
APP_DIR="$HOME/.local/share/applications"
AUTOSTART_DIR="$HOME/.config/autostart"
ICON_DIR="$HOME/.local/share/icons"
UNIT_PATH="$UNIT_DIR/freebuds-neo-bridge.service"
DESKTOP_PATH="$APP_DIR/freebuds-neo.desktop"
AUTOSTART_PATH="$AUTOSTART_DIR/freebuds-neo-tray.desktop"
ICON_PATH="$ICON_DIR/freebuds-neo.jpg"
PYTHON_BIN="$(command -v python3)"

echo "==> Building HUAWEI FreeBuds Neo Companion..."
cd "$REPO_ROOT"
npm run build

mkdir -p "$UNIT_DIR" "$APP_DIR" "$AUTOSTART_DIR" "$ICON_DIR"
cp "$REPO_ROOT/apps/web/public/assets/applogo.jpg" "$ICON_PATH"
chmod +x "$REPO_ROOT/tools/rfcomm-bridge/tray.py"

cat > "$UNIT_PATH" <<EOF
[Unit]
Description=HUAWEI FreeBuds Neo RFCOMM Bridge & Companion Web Server
After=bluetooth.target local-fs.target default.target

[Service]
Type=simple
WorkingDirectory=$REPO_ROOT
ExecStart="$PYTHON_BIN" "$REPO_ROOT/tools/rfcomm-bridge/bridge.py" --serve "$REPO_ROOT/apps/web/dist"
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
EOF

LAUNCH_CMD="xdg-open http://127.0.0.1:17420"
for browser in chromium google-chrome brave-browser microsoft-edge; do
  if command -v "$browser" >/dev/null 2>&1; then
    LAUNCH_CMD="$browser --app=http://127.0.0.1:17420"
    break
  fi
done

cat > "$DESKTOP_PATH" <<EOF
[Desktop Entry]
Name=FreeBuds Neo
Comment=HUAWEI FreeBuds Neo Companion App
Exec=$LAUNCH_CMD
Icon=$ICON_PATH
Terminal=false
Type=Application
Categories=AudioVideo;Utility;
StartupWMClass=127.0.0.1
EOF

update-desktop-database "$APP_DIR" 2>/dev/null || true

echo "==> Enabling systemd --user service..."
systemctl --user daemon-reload
systemctl --user enable --now freebuds-neo-bridge.service
systemctl --user restart freebuds-neo-bridge.service

if "$PYTHON_BIN" -c "import PySide6" 2>/dev/null || "$PYTHON_BIN" -c "import PyQt6" 2>/dev/null; then
  cat > "$AUTOSTART_PATH" <<EOF
[Desktop Entry]
Name=FreeBuds Neo Tray
Comment=System tray battery & ANC controller for HUAWEI FreeBuds Neo
Exec="$PYTHON_BIN" "$REPO_ROOT/tools/rfcomm-bridge/tray.py"
Icon=$ICON_PATH
Terminal=false
Type=Application
X-GNOME-Autostart-enabled=true
EOF
  pkill -f "tools/rfcomm-bridge/tray.py" 2>/dev/null || true
  if [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; then
    nohup "$PYTHON_BIN" "$REPO_ROOT/tools/rfcomm-bridge/tray.py" >/dev/null 2>&1 &
  fi
  echo "==> Installed cross-DE system tray autostart ($AUTOSTART_PATH)"
else
  echo "==> Note: Install PySide6 or PyQt6 to enable the system tray icon."
fi

echo ""
echo "Done! Background service is running at http://127.0.0.1:17420"
echo "You can launch 'FreeBuds Neo' from your app launcher or use the system tray icon."
