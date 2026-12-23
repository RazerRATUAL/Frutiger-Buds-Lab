#!/usr/bin/env python3
"""
Zero-dependency WebSocket <-> Bluetooth RFCOMM shared hub + PWA HTTP server
+ polite peek-and-release 0x5A monitor & low-battery notifier for HUAWEI FreeBuds Neo.

Designed to coexist peacefully with dual-device multipoint (e.g. Android/iOS phone):
- Holds RFCOMM Channel 1 ONLY while a browser client is actively open, or for ~1.5s
  during an on-demand tray action / infrequent background battery peek.
- Backs off for 30s whenever RFCOMM is busy or reset by peer so it never fights
  your phone for control channel ownership.

Usage:
  python3 tools/rfcomm-bridge/bridge.py [--mac E4:DC:43:0A:78:38] [--channel 1] [--port 17420] [--serve apps/web/dist]
"""
import argparse
import asyncio
import base64
import hashlib
import json
import mimetypes
import re
import shutil
import socket
import struct
import subprocess
import sys
import time
from pathlib import Path
from urllib.parse import unquote

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
REPO_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_ICON = REPO_ROOT / "apps" / "web" / "public" / "assets" / "applogo.jpg"

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/jpeg", ".jpg")
mimetypes.add_type("image/png", ".png")
mimetypes.add_type("image/svg+xml", ".svg")

ANC_MODE_TO_BYTE = {"off": 0, "cancellation": 1, "awareness": 2}
BYTE_TO_ANC_MODE = {0: "off", 1: "cancellation", 2: "awareness"}
BYTE_TO_CANCEL_LEVEL = {0: "general", 1: "cozy", 2: "ultra", 3: "dynamic"}
BYTE_TO_AWARENESS_LEVEL = {1: "voice_boost", 2: "normal"}


# =============================================================================
# 0x5A Binary Protocol Helpers (CRC-16/XMODEM + Frame Codec + Stream Parser)
# =============================================================================

def crc16_xmodem(data: bytes) -> int:
    crc = 0x0000
    for b in data:
        crc ^= b << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return crc


def encode_5a_frame(cmd_hex: str, params: list[tuple[int, bytes | int]] | None = None) -> bytes:
    cmd_bytes = bytes.fromhex(cmd_hex)
    if len(cmd_bytes) != 2:
        raise ValueError(f"Command ID must be 2 bytes, got {cmd_hex!r}")

    tlv_parts = bytearray()
    for tag, val in (params or []):
        raw = bytes([val & 0xFF]) if isinstance(val, int) else bytes(val)
        if len(raw) > 255:
            raise ValueError(f"TLV tag {tag} exceeds 255 bytes")
        tlv_parts.append(tag & 0xFF)
        tlv_parts.append(len(raw))
        tlv_parts.extend(raw)

    payload_len = 3 + len(tlv_parts)  # reserved(1) + cmd(2) + TLVs
    header_and_body = bytes([0x5A, (payload_len >> 8) & 0xFF, payload_len & 0xFF, 0x00]) + cmd_bytes + bytes(tlv_parts)
    crc = crc16_xmodem(header_and_body)
    return header_and_body + struct.pack(">H", crc)


def read_rq_5a(cmd_hex: str, tags: list[int]) -> bytes:
    return encode_5a_frame(cmd_hex, [(t, b"") for t in tags])


class StreamParser5A:
    """Streaming reassembler for fragmented/coalesced 0x5A RFCOMM frames."""

    def __init__(self) -> None:
        self._buf = bytearray()

    def reset(self) -> None:
        self._buf.clear()

    def push(self, chunk: bytes) -> list[tuple[str, dict[int, bytes]]]:
        if chunk:
            self._buf.extend(chunk)
        frames: list[tuple[str, dict[int, bytes]]] = []

        while len(self._buf) >= 8:
            idx = self._buf.find(0x5A)
            if idx == -1:
                self._buf.clear()
                break
            if idx > 0:
                del self._buf[:idx]
            if len(self._buf) < 8:
                break

            payload_len = (self._buf[1] << 8) | self._buf[2]
            if payload_len < 3 or payload_len > 4096 or self._buf[3] != 0x00:
                del self._buf[0]
                continue

            total_len = 5 + payload_len  # magic(1) + len(2) + payload + crc(2)
            if len(self._buf) < total_len:
                break

            frame_bytes = bytes(self._buf[:total_len])
            expected_crc = struct.unpack(">H", frame_bytes[-2:])[0]
            actual_crc = crc16_xmodem(frame_bytes[:-2])
            if expected_crc != actual_crc:
                del self._buf[0]
                continue

            del self._buf[:total_len]
            cmd_hex = frame_bytes[4:6].hex().upper()
            params: dict[int, bytes] = {}
            pos = 6
            end = 3 + payload_len
            while pos + 2 <= end:
                tag = frame_bytes[pos]
                tlen = frame_bytes[pos + 1]
                pos += 2
                if pos + tlen > end:
                    break
                params[tag] = frame_bytes[pos : pos + tlen]
                pos += tlen
            frames.append((cmd_hex, params))

        return frames


# =============================================================================
# Low-Battery Desktop Notifier (notify-send with per-earbud hysteresis)
# =============================================================================

class LowBatteryNotifier:
    def __init__(self, threshold: int = 15, enabled: bool = True, icon_path: Path | None = None) -> None:
        self.threshold = max(1, min(50, threshold))
        self.enabled = enabled
        self.icon_path = icon_path if icon_path and icon_path.is_file() else None
        self._warned: dict[str, bool] = {"left": False, "right": False}
        self._critical: dict[str, bool] = {"left": False, "right": False}

    def reset(self) -> None:
        self._warned = {"left": False, "right": False}
        self._critical = {"left": False, "right": False}

    def check(self, battery: dict) -> list[tuple[str, str, str]]:
        """
        Inspect battery dict and return list of (urgency, title, body) alerts to send.
        Uses hysteresis: re-arms only when level rises above threshold + 10 or earbud charges.
        """
        if not self.enabled:
            return []

        alerts: list[tuple[str, str, str]] = []
        rearm_level = min(95, self.threshold + 10)

        for side, label in (("left", "Left Earbud"), ("right", "Right Earbud")):
            pct = battery.get(side)
            charging = bool(battery.get(f"{side}Charging", False))

            if pct is None or charging:
                self._warned[side] = False
                self._critical[side] = False
                continue

            if pct > rearm_level:
                self._warned[side] = False
                self._critical[side] = False
                continue

            if pct <= 5 and not self._critical[side]:
                self._critical[side] = True
                self._warned[side] = True
                alerts.append(
                    (
                        "critical",
                        f"FreeBuds Neo · {label} Critical ({pct}%)",
                        "Put your earbud in the charging case soon to avoid power-off.",
                    )
                )
            elif pct <= self.threshold and not self._warned[side]:
                self._warned[side] = True
                alerts.append(
                    (
                        "normal",
                        f"FreeBuds Neo · {label} Low ({pct}%)",
                        "Battery is running low.",
                    )
                )

        return alerts

    async def notify(self, urgency: str, title: str, body: str) -> bool:
        if not shutil.which("notify-send"):
            return False
        cmd = [
            "notify-send",
            "--app-name=FreeBuds Neo",
            f"--urgency={urgency}",
        ]
        if self.icon_path is not None:
            cmd.append(f"--icon={self.icon_path}")
        cmd.extend([title, body])
        try:
            proc = await asyncio.create_subprocess_exec(
                *cmd,
                stdout=asyncio.subprocess.DEVNULL,
                stderr=asyncio.subprocess.DEVNULL,
            )
            await asyncio.wait_for(proc.wait(), timeout=3.0)
            return proc.returncode == 0
        except Exception:
            return False

    async def dispatch(self, battery: dict) -> None:
        for urgency, title, body in self.check(battery):
            print(f"[notify] {urgency}: {title}")
            await self.notify(urgency, title, body)

    async def send_test(self) -> bool:
        return await self.notify(
            "normal",
            f"FreeBuds Neo · Low-Battery Alerts Active (≤ {self.threshold}%)",
            "You will be notified automatically when an earbud runs low.",
        )


# =============================================================================
# Bluetooth & WebSocket Helpers
# =============================================================================

def find_freebuds_mac() -> str | None:
    try:
        out = subprocess.check_output(["bluetoothctl", "devices"], text=True, timeout=3)
        for line in out.splitlines():
            if "FreeBuds Neo" in line or "HUAWEI FreeBuds" in line:
                m = re.search(r"([0-9A-Fa-f]{2}(?::[0-9A-Fa-f]{2}){5})", line)
                if m:
                    return m.group(1).upper()
    except Exception:
        pass
    return None


def encode_ws_frame(payload: bytes, opcode: int = 0x2) -> bytes:
    header = bytearray([0x80 | (opcode & 0x0F)])
    length = len(payload)
    if length < 126:
        header.append(length)
    elif length < 65536:
        header.append(126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", length))
    return bytes(header) + payload


def encode_ws_close(code: int, reason: str) -> bytes:
    reason_bytes = reason.encode("utf-8", errors="ignore")[:120]
    payload = struct.pack("!H", code) + reason_bytes
    return encode_ws_frame(payload, opcode=0x8)


async def read_ws_frame(reader: asyncio.StreamReader) -> tuple[int, bytes] | None:
    try:
        hdr = await reader.readexactly(2)
    except asyncio.IncompleteReadError:
        return None
    b1, b2 = hdr[0], hdr[1]
    opcode = b1 & 0x0F
    masked = (b2 & 0x80) != 0
    length = b2 & 0x7F

    if length == 126:
        length = struct.unpack("!H", await reader.readexactly(2))[0]
    elif length == 127:
        length = struct.unpack("!Q", await reader.readexactly(8))[0]

    mask_key = await reader.readexactly(4) if masked else b""
    payload = bytearray(await reader.readexactly(length))
    if masked:
        for i in range(length):
            payload[i] ^= mask_key[i % 4]
    return opcode, bytes(payload)


# =============================================================================
# Shared RFCOMM Hub + Polite Peek-and-Release Monitor
# =============================================================================

class RfcommHub:
    COOLDOWN_SEC = 30.0
    BG_CHECK_INTERVAL_SEC = 15.0
    BG_PEEK_INTERVAL_SEC = 180.0

    def __init__(
        self,
        mac: str | None,
        channel: int,
        notifier: LowBatteryNotifier | None = None,
        bg_monitor: bool = True,
    ) -> None:
        self.mac = mac
        self.channel = channel
        self.notifier = notifier
        self.bg_monitor = bg_monitor
        self.sock: socket.socket | None = None
        self.clients: set[asyncio.StreamWriter] = set()
        self._connect_lock = asyncio.Lock()
        self._write_lock = asyncio.Lock()
        self._reader_task: asyncio.Task[None] | None = None
        self._idle_close_task: asyncio.Task[None] | None = None
        self._bg_task: asyncio.Task[None] | None = None
        self._bt_cache_ts = 0.0
        self._bt_cache_val = False
        self._cooldown_until = 0.0
        self._parser = StreamParser5A()
        self._anc_event = asyncio.Event()
        self._bat_event = asyncio.Event()
        self.state: dict = {
            "battery": {
                "left": None,
                "right": None,
                "case": None,
                "leftCharging": False,
                "rightCharging": False,
                "caseCharging": False,
            },
            "anc": {
                "mode": "off",
                "cancelLevel": "dynamic",
                "awarenessLevel": "normal",
            },
            "updatedAt": None,
        }

    def start_background_monitor(self) -> None:
        if self.bg_monitor and self._bg_task is None:
            self._bg_task = asyncio.create_task(self._bg_monitor_loop())

    def resolve_mac(self) -> str | None:
        if not self.mac:
            self.mac = find_freebuds_mac()
        return self.mac

    def in_cooldown(self) -> bool:
        return time.monotonic() < self._cooldown_until

    def _trigger_cooldown(self, seconds: float = COOLDOWN_SEC) -> None:
        self._cooldown_until = max(self._cooldown_until, time.monotonic() + seconds)

    def _clear_battery_state(self) -> None:
        if self.notifier is not None:
            self.notifier.reset()
        self.state["battery"] = {
            "left": None,
            "right": None,
            "case": None,
            "leftCharging": False,
            "rightCharging": False,
            "caseCharging": False,
        }

    async def check_bt_connected(self) -> bool:
        if self.sock is not None:
            return True
        mac = self.resolve_mac()
        if not mac:
            return False
        now = time.monotonic()
        if now - self._bt_cache_ts < 2.0:
            return self._bt_cache_val
        connected = False
        try:
            proc = await asyncio.create_subprocess_exec(
                "bluetoothctl",
                "info",
                mac,
                stdout=asyncio.subprocess.PIPE,
                stderr=asyncio.subprocess.DEVNULL,
            )
            stdout, _ = await asyncio.wait_for(proc.communicate(), timeout=2.5)
            text = stdout.decode("utf-8", errors="ignore")
            if "BREDR.Connected:" in text:
                connected = "BREDR.Connected: yes" in text
            else:
                connected = "Connected: yes" in text

            # Passive zero-RFCOMM battery hint if BlueZ reports it while no 0x5A data is cached
            if connected and self.state["battery"]["left"] is None and self.state["battery"]["right"] is None:
                m = re.search(r"Battery Percentage:\s+0x[0-9a-fA-F]+\s+\((\d+)\)", text)
                if m:
                    pct = int(m.group(1))
                    if 0 <= pct <= 100:
                        self.state["battery"]["left"] = pct
                        self.state["battery"]["right"] = pct
        except Exception:
            connected = False
        self._bt_cache_ts = time.monotonic()
        self._bt_cache_val = connected
        return connected

    def snapshot(self, bt_connected: bool) -> dict:
        return {
            "ok": True,
            "mac": self.mac,
            "btConnected": bt_connected,
            "rfcommConnected": self.sock is not None,
            "rfcommCooldown": self.in_cooldown(),
            "clients": len(self.clients),
            "battery": dict(self.state["battery"]),
            "anc": dict(self.state["anc"]),
            "updatedAt": self.state["updatedAt"],
        }

    def _apply_5a_frame(self, cmd_hex: str, params: dict[int, bytes]) -> None:
        if cmd_hex in ("0108", "0127"):
            units = params.get(2)
            chg = params.get(3)
            bat = self.state["battery"]
            changed = False
            if units and len(units) >= 3:
                bat["left"] = None if units[0] == 255 else units[0]
                bat["right"] = None if units[1] == 255 else units[1]
                bat["case"] = None if units[2] == 255 else units[2]
                changed = True
            if chg and len(chg) >= 3:
                bat["leftCharging"] = chg[0] == 1
                bat["rightCharging"] = chg[1] == 1
                bat["caseCharging"] = chg[2] == 1
                changed = True
            if changed:
                self.state["updatedAt"] = time.strftime("%H:%M:%S")
                self._bat_event.set()
                if self.notifier is not None:
                    asyncio.create_task(self.notifier.dispatch(dict(bat)))

        elif cmd_hex == "2B2A":
            val = params.get(1)
            if val and len(val) >= 2:
                level_b, mode_b = val[0], val[1]
                mode = BYTE_TO_ANC_MODE.get(mode_b, "off")
                self.state["anc"]["mode"] = mode
                if mode == "cancellation" and level_b in BYTE_TO_CANCEL_LEVEL:
                    self.state["anc"]["cancelLevel"] = BYTE_TO_CANCEL_LEVEL[level_b]
                elif mode == "awareness" and level_b in BYTE_TO_AWARENESS_LEVEL:
                    self.state["anc"]["awarenessLevel"] = BYTE_TO_AWARENESS_LEVEL[level_b]
                self.state["updatedAt"] = time.strftime("%H:%M:%S")
                self._anc_event.set()

    def _cancel_idle_close(self) -> None:
        if self._idle_close_task is not None:
            self._idle_close_task.cancel()
            self._idle_close_task = None

    def _schedule_idle_close(self, delay: float = 2.0) -> None:
        if not self.clients and self.sock is not None:
            self._cancel_idle_close()
            self._idle_close_task = asyncio.create_task(self._close_after_grace(delay))

    async def add_client(self, writer: asyncio.StreamWriter) -> None:
        self._cancel_idle_close()
        self.clients.add(writer)
        await self.ensure_connected()

    async def remove_client(self, writer: asyncio.StreamWriter) -> None:
        self.clients.discard(writer)
        # Always release RFCOMM Channel 1 back to the phone once no browser client is open
        self._schedule_idle_close(2.0)

    async def _close_after_grace(self, delay: float = 2.0) -> None:
        try:
            await asyncio.sleep(delay)
            if not self.clients:
                await self.close_rfcomm()
        except asyncio.CancelledError:
            pass

    async def ensure_connected(self) -> None:
        async with self._connect_lock:
            if self.sock is not None:
                return

            mac = self.resolve_mac()
            if not mac:
                raise RuntimeError("No paired HUAWEI FreeBuds Neo found via bluetoothctl")

            loop = asyncio.get_running_loop()
            sock: socket.socket | None = None
            try:
                print(f"[bridge] Opening RFCOMM {mac} ch {self.channel}...")
                sock = socket.socket(
                    socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM
                )
                sock.setblocking(False)
                await asyncio.wait_for(
                    loop.sock_connect(sock, (mac, self.channel)), timeout=4.0
                )
                self.sock = sock
                self._cooldown_until = 0.0
                self._parser.reset()
                self._bt_cache_ts = time.monotonic()
                self._bt_cache_val = True
                self._reader_task = asyncio.create_task(self._bt_reader_loop())
                print(f"[bridge] RFCOMM connected to {mac} (channel {self.channel})")
            except Exception as exc:
                if sock is not None:
                    try:
                        sock.close()
                    except Exception:
                        pass
                self._trigger_cooldown()
                raise RuntimeError(f"RFCOMM connect failed: {exc}") from exc

    async def close_rfcomm(self) -> None:
        self._cancel_idle_close()
        if self._reader_task is not None:
            self._reader_task.cancel()
            self._reader_task = None
        if self.sock is not None:
            try:
                self.sock.close()
            except Exception:
                pass
            self.sock = None
            self._bt_cache_ts = 0.0
            print("[bridge] RFCOMM socket released.")

    async def write(self, payload: bytes) -> None:
        async with self._write_lock:
            if self.sock is None:
                await self.ensure_connected()
            assert self.sock is not None
            loop = asyncio.get_running_loop()
            await loop.sock_sendall(self.sock, payload)

    async def query_status(self, wait_timeout: float = 1.2) -> None:
        if self.sock is None:
            await self.ensure_connected()
        self._bat_event.clear()
        self._anc_event.clear()
        await self.write(read_rq_5a("0108", [1, 2, 3]))
        await self.write(read_rq_5a("2B2A", [1, 2]))
        try:
            await asyncio.wait_for(
                asyncio.gather(self._bat_event.wait(), self._anc_event.wait()),
                timeout=wait_timeout,
            )
        except asyncio.TimeoutError:
            pass

    async def peek_status(self) -> None:
        """Briefly query battery & ANC then release RFCOMM back to the phone."""
        if self.clients or self.in_cooldown():
            return
        try:
            await self.query_status()
        finally:
            self._schedule_idle_close(1.5)

    async def set_anc_mode(self, mode: str) -> None:
        if mode not in ANC_MODE_TO_BYTE:
            raise ValueError(f"Invalid ANC mode: {mode!r}")
        mode_b = ANC_MODE_TO_BYTE[mode]
        sub_b = 0x00 if mode == "off" else 0xFF
        self._anc_event.clear()
        await self.write(encode_5a_frame("2B04", [(1, bytes([mode_b, sub_b]))]))
        await asyncio.sleep(0.08)
        await self.write(read_rq_5a("2B2A", [1, 2]))
        try:
            await asyncio.wait_for(self._anc_event.wait(), timeout=1.5)
        except asyncio.TimeoutError:
            self.state["anc"]["mode"] = mode

    async def _bg_monitor_loop(self) -> None:
        was_bt_connected = False
        last_peek = 0.0
        try:
            while True:
                await asyncio.sleep(self.BG_CHECK_INTERVAL_SEC)
                if self.clients or self.sock is not None:
                    was_bt_connected = True
                    continue

                bt_ok = await self.check_bt_connected()
                if not bt_ok:
                    if was_bt_connected:
                        self._clear_battery_state()
                    was_bt_connected = False
                    continue

                now = time.monotonic()
                if not was_bt_connected:
                    was_bt_connected = True
                    # Let the phone complete its multipoint handshake first
                    await asyncio.sleep(4.0)
                    if not self.clients and not self.in_cooldown():
                        try:
                            await self.peek_status()
                            last_peek = time.monotonic()
                        except Exception as exc:
                            print(f"[monitor] Initial peek skipped: {exc}")
                elif now - last_peek >= self.BG_PEEK_INTERVAL_SEC and not self.in_cooldown():
                    try:
                        await self.peek_status()
                        last_peek = time.monotonic()
                    except Exception as exc:
                        print(f"[monitor] Periodic peek skipped: {exc}")
        except asyncio.CancelledError:
            return

    async def _bt_reader_loop(self) -> None:
        loop = asyncio.get_running_loop()
        peer_reset = False
        try:
            while self.sock is not None:
                data = await loop.sock_recv(self.sock, 4096)
                if not data:
                    break

                for cmd_hex, params in self._parser.push(data):
                    self._apply_5a_frame(cmd_hex, params)

                if self.clients:
                    frame = encode_ws_frame(data, opcode=0x2)
                    dead: list[asyncio.StreamWriter] = []
                    for w in list(self.clients):
                        try:
                            w.write(frame)
                            await w.drain()
                        except Exception:
                            dead.append(w)
                    for w in dead:
                        self.clients.discard(w)
        except asyncio.CancelledError:
            return
        except OSError as exc:
            if exc.errno in (103, 104):
                peer_reset = True
            print(f"[bridge] RFCOMM read loop ended: {exc}", file=sys.stderr)
        except Exception as exc:
            print(f"[bridge] RFCOMM read loop ended: {exc}", file=sys.stderr)
        finally:
            if self.sock is not None:
                try:
                    self.sock.close()
                except Exception:
                    pass
                self.sock = None
                self._bt_cache_ts = 0.0
            if peer_reset:
                # Phone took or reset Channel 1; pause retries politely for 30s
                self._trigger_cooldown()
            for w in list(self.clients):
                try:
                    w.write(encode_ws_close(1011, "RFCOMM connection dropped"))
                    await w.drain()
                    w.close()
                except Exception:
                    pass
            self.clients.clear()


# =============================================================================
# HTTP + WebSocket Server
# =============================================================================

async def send_http_response(
    writer: asyncio.StreamWriter,
    status: str,
    body: bytes = b"",
    content_type: str = "text/plain; charset=utf-8",
    extra_headers: list[str] | None = None,
    head_only: bool = False,
) -> None:
    headers = [
        f"HTTP/1.1 {status}",
        f"Content-Type: {content_type}",
        f"Content-Length: {len(body)}",
        "Connection: close",
    ]
    if extra_headers:
        headers.extend(extra_headers)
    raw = ("\r\n".join(headers) + "\r\n\r\n").encode("ascii")
    if not head_only and body:
        raw += body
    writer.write(raw)
    await writer.drain()


async def send_json(
    writer: asyncio.StreamWriter,
    status: str,
    data: dict,
    head_only: bool = False,
) -> None:
    payload = json.dumps(data).encode("utf-8")
    await send_http_response(
        writer,
        status,
        payload,
        content_type="application/json; charset=utf-8",
        extra_headers=[
            "Access-Control-Allow-Origin: *",
            "Cache-Control: no-store",
        ],
        head_only=head_only,
    )


async def handle_client(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    hub: RfcommHub,
    serve_root: Path | None,
) -> None:
    is_ws = False
    try:
        raw_req = await reader.readuntil(b"\r\n\r\n")
        req_text = raw_req.decode("utf-8", errors="ignore")
        lines = req_text.splitlines()
        if not lines:
            await send_http_response(writer, "400 Bad Request", b"Bad Request")
            return

        parts = lines[0].split(" ", 2)
        if len(parts) < 2:
            await send_http_response(writer, "400 Bad Request", b"Bad Request")
            return
        method = parts[0].upper()
        raw_path = parts[1].split("?", 1)[0]

        content_length = 0
        for line in lines[1:]:
            if line.lower().startswith("content-length:"):
                try:
                    content_length = max(0, min(65536, int(line.split(":", 1)[1].strip())))
                except ValueError:
                    content_length = 0

        key_match = re.search(r"Sec-WebSocket-Key:\s*(\S+)", req_text, re.IGNORECASE)
        if key_match:
            is_ws = True
            accept = base64.b64encode(
                hashlib.sha1((key_match.group(1) + WS_GUID).encode("ascii")).digest()
            ).decode("ascii")

            resp = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {accept}\r\n\r\n"
            )
            writer.write(resp.encode("ascii"))
            await writer.drain()

            print(f"[bridge] WS client connected (active={len(hub.clients) + 1})")
            await hub.add_client(writer)

            while True:
                frame = await read_ws_frame(reader)
                if frame is None:
                    break
                opcode, payload = frame
                if opcode == 0x8:  # close
                    break
                if opcode == 0x9:  # ping -> pong
                    writer.write(encode_ws_frame(payload, opcode=0xA))
                    await writer.drain()
                elif opcode in (0x1, 0x2):  # text / binary
                    await hub.write(payload)
            return

        if method == "OPTIONS" and (raw_path in ("/health", "/status") or raw_path.startswith("/api/")):
            await send_http_response(
                writer,
                "204 No Content",
                b"",
                extra_headers=[
                    "Access-Control-Allow-Origin: *",
                    "Access-Control-Allow-Methods: GET, POST, OPTIONS",
                    "Access-Control-Allow-Headers: Content-Type",
                ],
            )
            return

        if raw_path in ("/health", "/status") and method in ("GET", "HEAD"):
            bt_connected = await hub.check_bt_connected()
            await send_json(writer, "200 OK", hub.snapshot(bt_connected), head_only=(method == "HEAD"))
            return

        if raw_path == "/api/anc" and method == "POST":
            body_bytes = await reader.readexactly(content_length) if content_length > 0 else b"{}"
            try:
                body = json.loads(body_bytes.decode("utf-8", errors="ignore"))
                mode = str(body.get("mode", "")).strip()
                if mode not in ANC_MODE_TO_BYTE:
                    await send_json(writer, "400 Bad Request", {"ok": False, "error": "Invalid mode"})
                    return
            except Exception:
                await send_json(writer, "400 Bad Request", {"ok": False, "error": "Invalid JSON"})
                return

            try:
                await hub.set_anc_mode(mode)
                bt_connected = await hub.check_bt_connected()
                await send_json(writer, "200 OK", hub.snapshot(bt_connected))
            except Exception as exc:
                await send_json(writer, "503 Service Unavailable", {"ok": False, "error": str(exc)})
            finally:
                hub._schedule_idle_close(1.5)
            return

        if raw_path == "/api/refresh" and method == "POST":
            bt_connected = await hub.check_bt_connected()
            if bt_connected:
                try:
                    await hub.query_status()
                except Exception as exc:
                    await send_json(writer, "503 Service Unavailable", {"ok": False, "error": str(exc)})
                    return
                finally:
                    hub._schedule_idle_close(1.5)
            await send_json(writer, "200 OK", hub.snapshot(bt_connected))
            return

        if raw_path == "/api/test-notify" and method == "POST":
            ok = await hub.notifier.send_test() if hub.notifier else False
            await send_json(writer, "200 OK", {"ok": ok})
            return

        if serve_root is not None and method in ("GET", "HEAD"):
            rel = unquote(raw_path).lstrip("/") or "index.html"
            target = (serve_root / rel).resolve()
            if not target.is_relative_to(serve_root):
                await send_http_response(writer, "403 Forbidden", b"Forbidden")
                return
            if target.is_dir():
                target = (target / "index.html").resolve()
            if not target.is_file():
                target = (serve_root / "index.html").resolve()
            if not target.is_file():
                await send_http_response(writer, "404 Not Found", b"Not Found")
                return

            ctype, _ = mimetypes.guess_type(str(target))
            if not ctype:
                ctype = "application/octet-stream"
            cache_hdr = (
                "Cache-Control: no-cache"
                if target.name in ("index.html", "sw.js", "manifest.webmanifest")
                else "Cache-Control: public, max-age=86400"
            )
            data = target.read_bytes()
            await send_http_response(
                writer,
                "200 OK",
                data,
                content_type=ctype,
                extra_headers=[cache_hdr],
                head_only=(method == "HEAD"),
            )
            return

        await send_http_response(writer, "404 Not Found", b"Not Found")
    except asyncio.IncompleteReadError:
        pass
    except Exception as exc:
        print(f"[bridge] Client error: {exc}", file=sys.stderr)
        if is_ws:
            try:
                writer.write(encode_ws_close(1011, str(exc)))
                await writer.drain()
            except Exception:
                pass
    finally:
        if is_ws:
            await hub.remove_client(writer)
        try:
            writer.close()
            await writer.wait_closed()
        except Exception:
            pass
        if is_ws:
            print(f"[bridge] WS client disconnected (active={len(hub.clients)})")


async def main() -> None:
    parser = argparse.ArgumentParser(description="FreeBuds Neo WebSocket <-> RFCOMM Bridge")
    parser.add_argument("--mac", default=None, help="FreeBuds Neo MAC address")
    parser.add_argument("--channel", type=int, default=1, help="RFCOMM channel (default: 1)")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=17420, help="Bind port (default: 17420)")
    parser.add_argument("--serve", default=None, help="Optional static dist directory to serve over HTTP")
    parser.add_argument("--low-battery", type=int, default=15, help="Low-battery notification threshold %% (default: 15)")
    parser.add_argument("--no-notify", action="store_true", help="Disable desktop low-battery notifications")
    parser.add_argument("--no-bg-monitor", action="store_true", help="Disable background RFCOMM battery/ANC monitor")
    args = parser.parse_args()

    serve_root: Path | None = None
    if args.serve:
        p = Path(args.serve).resolve()
        if not p.is_dir():
            print(f"Error: --serve directory does not exist: {p}", file=sys.stderr)
            sys.exit(1)
        serve_root = p

    mac = args.mac or find_freebuds_mac()
    notifier = LowBatteryNotifier(
        threshold=args.low_battery,
        enabled=(not args.no_notify),
        icon_path=DEFAULT_ICON,
    )
    hub = RfcommHub(
        mac,
        args.channel,
        notifier=notifier,
        bg_monitor=(not args.no_bg_monitor),
    )
    hub.start_background_monitor()

    server = await asyncio.start_server(
        lambda r, w: handle_client(r, w, hub, serve_root),
        args.host,
        args.port,
    )
    target_desc = mac or "auto-detect on connect"
    serve_desc = f" + serving {serve_root}" if serve_root else ""
    print(f"[bridge] Listening on http/ws://{args.host}:{args.port} -> {target_desc} (RFCOMM ch {args.channel}){serve_desc}")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[bridge] Stopped.")
