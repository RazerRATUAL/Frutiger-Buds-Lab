#!/usr/bin/env python3
"""
Zero-dependency WebSocket <-> Bluetooth RFCOMM shared hub for HUAWEI FreeBuds Neo.
Allows any browser (Firefox, Chrome, Edge) to talk to paired FreeBuds Neo
on Linux/Windows over a single shared AF_BLUETOOTH RFCOMM socket, preventing
"Device or resource busy" errors across page refreshes, Vite HMR, or multiple tabs.

Usage:
  python3 tools/rfcomm-bridge/bridge.py [--mac E4:DC:43:0A:78:38] [--channel 1] [--port 17420]
"""
import argparse
import asyncio
import base64
import hashlib
import re
import socket
import struct
import subprocess
import sys

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"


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


class RfcommHub:
    def __init__(self, mac: str, channel: int) -> None:
        self.mac = mac
        self.channel = channel
        self.sock: socket.socket | None = None
        self.clients: set[asyncio.StreamWriter] = set()
        self._connect_lock = asyncio.Lock()
        self._write_lock = asyncio.Lock()
        self._reader_task: asyncio.Task[None] | None = None
        self._idle_close_task: asyncio.Task[None] | None = None

    async def add_client(self, writer: asyncio.StreamWriter) -> None:
        if self._idle_close_task is not None:
            self._idle_close_task.cancel()
            self._idle_close_task = None
        self.clients.add(writer)
        await self.ensure_connected()

    async def remove_client(self, writer: asyncio.StreamWriter) -> None:
        self.clients.discard(writer)
        if not self.clients and self.sock is not None:
            # 2-second grace window so Vite HMR / page refreshes reuse the live socket
            if self._idle_close_task is not None:
                self._idle_close_task.cancel()
            self._idle_close_task = asyncio.create_task(self._close_after_grace())

    async def _close_after_grace(self) -> None:
        try:
            await asyncio.sleep(2.0)
            if not self.clients:
                await self.close_rfcomm()
        except asyncio.CancelledError:
            pass

    async def ensure_connected(self) -> None:
        async with self._connect_lock:
            if self.sock is not None:
                return

            loop = asyncio.get_running_loop()
            last_err: Exception | None = None
            for attempt in range(3):
                sock: socket.socket | None = None
                try:
                    print(f"[bridge] Opening RFCOMM {self.mac} ch {self.channel} (attempt {attempt + 1})...")
                    sock = socket.socket(
                        socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM
                    )
                    sock.setblocking(False)
                    await asyncio.wait_for(
                        loop.sock_connect(sock, (self.mac, self.channel)), timeout=5.0
                    )
                    self.sock = sock
                    self._reader_task = asyncio.create_task(self._bt_reader_loop())
                    print(f"[bridge] RFCOMM connected to {self.mac} (channel {self.channel})")
                    return
                except Exception as exc:
                    last_err = exc
                    if sock is not None:
                        try:
                            sock.close()
                        except Exception:
                            pass
                    await asyncio.sleep(0.4)

            raise RuntimeError(f"RFCOMM connect failed: {last_err}")

    async def close_rfcomm(self) -> None:
        if self._reader_task is not None:
            self._reader_task.cancel()
            self._reader_task = None
        if self.sock is not None:
            try:
                self.sock.close()
            except Exception:
                pass
            self.sock = None
            print("[bridge] RFCOMM socket closed.")

    async def write(self, payload: bytes) -> None:
        async with self._write_lock:
            if self.sock is None:
                await self.ensure_connected()
            assert self.sock is not None
            loop = asyncio.get_running_loop()
            await loop.sock_sendall(self.sock, payload)

    async def _bt_reader_loop(self) -> None:
        loop = asyncio.get_running_loop()
        try:
            while self.sock is not None:
                data = await loop.sock_recv(self.sock, 4096)
                if not data:
                    break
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
        except Exception as exc:
            print(f"[bridge] RFCOMM read loop ended: {exc}", file=sys.stderr)
        finally:
            if self.sock is not None:
                try:
                    self.sock.close()
                except Exception:
                    pass
                self.sock = None
            for w in list(self.clients):
                try:
                    w.write(encode_ws_close(1011, "RFCOMM connection dropped"))
                    await w.drain()
                    w.close()
                except Exception:
                    pass
            self.clients.clear()


async def handle_client(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    hub: RfcommHub,
) -> None:
    try:
        raw_req = await reader.readuntil(b"\r\n\r\n")
        req_text = raw_req.decode("utf-8", errors="ignore")
        key_match = re.search(r"Sec-WebSocket-Key:\s*(\S+)", req_text, re.IGNORECASE)
        if not key_match:
            writer.write(b"HTTP/1.1 400 Bad Request\r\n\r\n")
            await writer.drain()
            return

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
    except Exception as exc:
        print(f"[bridge] Client error: {exc}", file=sys.stderr)
        try:
            writer.write(encode_ws_close(1011, str(exc)))
            await writer.drain()
        except Exception:
            pass
    finally:
        await hub.remove_client(writer)
        try:
            writer.close()
            await writer.wait_closed()
        except Exception:
            pass
        print(f"[bridge] WS client disconnected (active={len(hub.clients)})")


async def main() -> None:
    parser = argparse.ArgumentParser(description="FreeBuds Neo WebSocket <-> RFCOMM Bridge")
    parser.add_argument("--mac", default=None, help="FreeBuds Neo MAC address")
    parser.add_argument("--channel", type=int, default=1, help="RFCOMM channel (default: 1)")
    parser.add_argument("--host", default="127.0.0.1", help="WebSocket bind host")
    parser.add_argument("--port", type=int, default=17420, help="WebSocket bind port")
    args = parser.parse_args()

    mac = args.mac or find_freebuds_mac()
    if not mac:
        print(
            "Error: Could not auto-detect FreeBuds Neo. Pass --mac XX:XX:XX:XX:XX:XX",
            file=sys.stderr,
        )
        sys.exit(1)

    hub = RfcommHub(mac, args.channel)
    server = await asyncio.start_server(
        lambda r, w: handle_client(r, w, hub),
        args.host,
        args.port,
    )
    print(f"[bridge] Listening on ws://{args.host}:{args.port} -> {mac} (RFCOMM ch {args.channel})")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        print("\n[bridge] Stopped.")
