#!/usr/bin/env python3
"""
Cross-desktop Linux (KDE Plasma, GNOME w/ AppIndicator, Waybar/Hyprland, XFCE, Cinnamon, etc.)
System Tray Icon for HUAWEI FreeBuds Neo.

Talks over localhost HTTP to tools/rfcomm-bridge/bridge.py so it never fights the
web app for the Bluetooth RFCOMM socket.

Usage:
  python3 tools/rfcomm-bridge/tray.py [--url http://127.0.0.1:17420]
"""
import argparse
import json
import shutil
import subprocess
import sys
import threading
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

try:
    from PySide6.QtCore import QObject, QTimer, Qt, Signal
    from PySide6.QtGui import QAction, QActionGroup, QColor, QIcon, QPainter, QPainterPath, QPen, QPixmap
    from PySide6.QtWidgets import QApplication, QMenu, QSystemTrayIcon
except ImportError:
    try:
        from PyQt6.QtCore import QObject, QTimer, Qt, pyqtSignal as Signal
        from PyQt6.QtGui import QAction, QActionGroup, QColor, QIcon, QPainter, QPainterPath, QPen, QPixmap
        from PyQt6.QtWidgets import QApplication, QMenu, QSystemTrayIcon
    except ImportError:
        print(
            "Error: PySide6 or PyQt6 is required for the system tray icon.\n"
            "Install one with your package manager (e.g. 'sudo pacman -S pyside6' or 'pip install PySide6').",
            file=sys.stderr,
        )
        sys.exit(1)

REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ICON = REPO_ROOT / "apps" / "web" / "public" / "assets" / "applogo.jpg"
USER_ICON = Path.home() / ".local" / "share" / "icons" / "freebuds-neo.jpg"

ANC_LABELS = {
    "cancellation": "ANC",
    "awareness": "Awareness",
    "off": "Off",
}


def format_battery_summary(status: dict | None) -> str:
    if not status:
        return "Bridge Offline"
    if not status.get("btConnected"):
        return "Disconnected"
    bat = status.get("battery") or {}
    parts = []
    for key, label, chg_key in (
        ("left", "L", "leftCharging"),
        ("right", "R", "rightCharging"),
        ("case", "Case", "caseCharging"),
    ):
        val = bat.get(key)
        if val is None:
            parts.append(f"{label}: —")
        else:
            bolt = "⚡" if bat.get(chg_key) else ""
            parts.append(f"{label}: {val}%{bolt}")
    return "  ·  ".join(parts)


def format_tooltip(status: dict | None) -> str:
    if not status:
        return "FreeBuds Neo · Bridge Offline"
    if not status.get("btConnected"):
        return "FreeBuds Neo · Disconnected"
    bat_str = format_battery_summary(status)
    anc_mode = (status.get("anc") or {}).get("mode", "off")
    anc_label = ANC_LABELS.get(anc_mode, anc_mode)
    return f"FreeBuds Neo\n{bat_str}\nNoise Control: {anc_label}"


def build_orb_icon(connected: bool) -> QIcon:
    size = 64
    canvas = QPixmap(size, size)
    canvas.fill(Qt.GlobalColor.transparent)

    painter = QPainter(canvas)
    painter.setRenderHint(QPainter.RenderHint.Antialiasing, True)
    painter.setRenderHint(QPainter.RenderHint.SmoothPixmapTransform, True)

    icon_path = USER_ICON if USER_ICON.is_file() else DEFAULT_ICON
    if icon_path.is_file():
        src = QPixmap(str(icon_path))
        if not src.isNull():
            clip = QPainterPath()
            clip.addEllipse(2, 2, size - 4, size - 4)
            painter.save()
            painter.setClipPath(clip)
            scaled = src.scaled(
                size - 4,
                size - 4,
                Qt.AspectRatioMode.KeepAspectRatioByExpanding,
                Qt.TransformationMode.SmoothTransformation,
            )
            painter.drawPixmap(2, 2, scaled)
            if not connected:
                painter.fillRect(2, 2, size - 4, size - 4, QColor(40, 24, 32, 95))
            painter.restore()
    else:
        painter.setBrush(QColor("#D9899E" if connected else "#7A666E"))
        painter.setPen(Qt.PenStyle.NoPen)
        painter.drawEllipse(4, 4, size - 8, size - 8)

    # Crisp glass rim
    painter.setBrush(Qt.BrushStyle.NoBrush)
    painter.setPen(QPen(QColor(255, 255, 255, 210 if connected else 120), 2.5))
    painter.drawEllipse(2, 2, size - 4, size - 4)

    # Subtle status dot in bottom-right corner
    dot_color = QColor("#E5A3B7") if connected else QColor("#9C8B92")
    painter.setBrush(dot_color)
    painter.setPen(QPen(QColor(255, 255, 255, 235), 2.2))
    painter.drawEllipse(size - 20, size - 20, 16, 16)

    painter.end()
    return QIcon(canvas)


def open_companion_window(url: str) -> None:
    for browser in ("chromium", "google-chrome", "brave-browser", "microsoft-edge"):
        if shutil.which(browser):
            try:
                subprocess.Popen(
                    [browser, f"--app={url}"],
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                )
                return
            except Exception:
                pass
    webbrowser.open(url)


class BridgeSignals(QObject):
    status_updated = Signal(object)


class FreeBudsTrayApp:
    def __init__(self, app: QApplication, base_url: str) -> None:
        self.app = app
        self.base_url = base_url.rstrip("/")
        self.signals = BridgeSignals()
        self.signals.status_updated.connect(self._apply_status)

        self._last_connected: bool | None = None
        self._icon_connected = build_orb_icon(True)
        self._icon_disconnected = build_orb_icon(False)

        self.tray = QSystemTrayIcon(self._icon_disconnected, parent=app)
        self.tray.setToolTip("FreeBuds Neo · Connecting...")
        self.tray.activated.connect(self._on_activated)

        self.menu = QMenu()
        self.status_action = QAction("FreeBuds Neo · Checking...", self.menu)
        self.status_action.setEnabled(False)
        self.menu.addAction(self.status_action)
        self.menu.addSeparator()

        self.anc_group = QActionGroup(self.menu)
        self.anc_group.setExclusive(True)
        self.anc_actions: dict[str, QAction] = {}
        for mode, label in (("cancellation", "ANC"), ("awareness", "Awareness"), ("off", "Off")):
            act = QAction(label, self.menu)
            act.setCheckable(True)
            act.setEnabled(False)
            act.triggered.connect(lambda _checked=False, m=mode: self._send_anc(m))
            self.anc_group.addAction(act)
            self.menu.addAction(act)
            self.anc_actions[mode] = act

        self.menu.addSeparator()
        open_act = QAction("Open FreeBuds Neo", self.menu)
        open_act.triggered.connect(lambda: open_companion_window(self.base_url))
        self.menu.addAction(open_act)

        refresh_act = QAction("Refresh Status", self.menu)
        refresh_act.triggered.connect(self._refresh_now)
        self.menu.addAction(refresh_act)

        test_notify_act = QAction("Test Low-Battery Alert", self.menu)
        test_notify_act.triggered.connect(self._test_notify)
        self.menu.addAction(test_notify_act)

        self.menu.addSeparator()
        quit_act = QAction("Quit Tray", self.menu)
        quit_act.triggered.connect(self.app.quit)
        self.menu.addAction(quit_act)

        self.tray.setContextMenu(self.menu)
        self.tray.show()

        self.timer = QTimer(app)
        self.timer.timeout.connect(self._poll_status)
        self.timer.start(5000)
        self._poll_status()

    def _on_activated(self, reason) -> None:
        if reason == QSystemTrayIcon.ActivationReason.Trigger:
            open_companion_window(self.base_url)

    def _http_worker(self, path: str, method: str = "GET", body: dict | None = None) -> None:
        def run() -> None:
            url = f"{self.base_url}{path}"
            data = json.dumps(body).encode("utf-8") if body is not None else None
            headers = {"Content-Type": "application/json"} if data is not None else {}
            req = urllib.request.Request(url, data=data, headers=headers, method=method)
            try:
                with urllib.request.urlopen(req, timeout=2.5) as resp:
                    parsed = json.loads(resp.read().decode("utf-8"))
                    if path in ("/status", "/api/anc", "/api/refresh"):
                        self.signals.status_updated.emit(parsed)
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, OSError):
                if path == "/status":
                    self.signals.status_updated.emit(None)

        threading.Thread(target=run, daemon=True).start()

    def _poll_status(self) -> None:
        self._http_worker("/status", method="GET")

    def _refresh_now(self) -> None:
        self._http_worker("/api/refresh", method="POST", body={})

    def _send_anc(self, mode: str) -> None:
        self._http_worker("/api/anc", method="POST", body={"mode": mode})

    def _test_notify(self) -> None:
        self._http_worker("/api/test-notify", method="POST", body={})

    def _apply_status(self, status: dict | None) -> None:
        connected = bool(status and status.get("btConnected"))
        if self._last_connected is not connected:
            self._last_connected = connected
            self.tray.setIcon(self._icon_connected if connected else self._icon_disconnected)

        self.tray.setToolTip(format_tooltip(status))
        self.status_action.setText(format_battery_summary(status))

        anc_mode = (status.get("anc") or {}).get("mode", "off") if status else "off"
        for mode, act in self.anc_actions.items():
            act.setEnabled(connected)
            act.setChecked(connected and mode == anc_mode)


def main() -> None:
    parser = argparse.ArgumentParser(description="FreeBuds Neo System Tray Icon")
    parser.add_argument("--url", default="http://127.0.0.1:17420", help="Bridge HTTP base URL")
    args = parser.parse_args()

    app = QApplication(sys.argv)
    app.setApplicationName("FreeBuds Neo")
    app.setQuitOnLastWindowClosed(False)

    if not QSystemTrayIcon.isSystemTrayAvailable():
        print("Warning: System tray is not currently available; waiting anyway.", file=sys.stderr)

    _controller = FreeBudsTrayApp(app, args.url)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
