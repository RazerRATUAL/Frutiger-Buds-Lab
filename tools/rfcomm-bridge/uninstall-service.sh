#!/usr/bin/env bash
set -euo pipefail

UNIT_PATH="$HOME/.config/systemd/user/freebuds-neo-bridge.service"
DESKTOP_PATH="$HOME/.local/share/applications/freebuds-neo.desktop"
AUTOSTART_PATH="$HOME/.config/autostart/freebuds-neo-tray.desktop"
ICON_PATH="$HOME/.local/share/icons/freebuds-neo.jpg"

pkill -f "tools/rfcomm-bridge/tray.py" 2>/dev/null || true
systemctl --user disable --now freebuds-neo-bridge.service 2>/dev/null || true
rm -f "$UNIT_PATH" "$DESKTOP_PATH" "$AUTOSTART_PATH" "$ICON_PATH"
systemctl --user daemon-reload

echo "Removed freebuds-neo-bridge.service, tray autostart, desktop entry, and icon."
