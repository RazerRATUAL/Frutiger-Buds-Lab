#!/usr/bin/env bash
set -euo pipefail

UNIT_PATH="$HOME/.config/systemd/user/freebuds-neo-bridge.service"
DESKTOP_PATH="$HOME/.local/share/applications/freebuds-neo.desktop"
ICON_PATH="$HOME/.local/share/icons/freebuds-neo.jpg"

systemctl --user disable --now freebuds-neo-bridge.service 2>/dev/null || true
rm -f "$UNIT_PATH" "$DESKTOP_PATH" "$ICON_PATH"
systemctl --user daemon-reload

echo "Removed freebuds-neo-bridge.service, desktop entry, and icon."
