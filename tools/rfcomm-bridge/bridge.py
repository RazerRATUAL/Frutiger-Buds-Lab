#!/usr/bin/env python3
"""
Zero-dependency WebSocket <-> Bluetooth RFCOMM bridge for HUAWEI FreeBuds Neo.
Allows any browser (Firefox, Chrome, Edge) to talk directly to paired FreeBuds Neo
on Linux/Windows over native AF_BLUETOOTH RFCOMM sockets.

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


async def handle_client(
    reader: asyncio.StreamReader,
    writer: asyncio.StreamWriter,
    mac: str,
    channel: int,
) -> None:
    rfcomm_sock: socket.socket | None = None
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

        print(f"[bridge] WS client connected -> opening RFCOMM {mac} ch {channel}...")
        rfcomm_sock = socket.socket(socket.AF_BLUETOOTH, socket.SOCK_STREAM, socket.BTPROTO_RFCOMM)
        rfcomm_sock.setblocking(False)
        loop = asyncio.get_running_loop()
        await asyncio.wait_for(loop.sock_connect(rfcomm_sock, (mac, channel)), timeout=5.0)
        print(f"[bridge] RFCOMM connected to {mac} (channel {channel})")

        async def bt_to_ws() -> None:
            while True:
                data = await loop.sock_recv(rfcomm_sock, 4096)
                if not data:
                    break
                writer.write(encode_ws_frame(data, opcode=0x2))
                await writer.drain()

        async def ws_to_bt() -> None:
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
                    await loop.sock_sendall(rfcomm_sock, payload)

        t1 = asyncio.create_task(bt_to_ws())
        t2 = asyncio.create_task(ws_to_bt())
        done, pending = await asyncio.wait({t1, t2}, return_when=asyncio.FIRST_COMPLETED)
        for p in pending:
            p.cancel()
    except Exception as e:
        print(f"[bridge] Connection error: {e}", file=sys.stderr)
    finally:
        if rfcomm_sock is not None:
            try:
                rfcomm_sock.close()
            except Exception:
                pass
        try:
            writer.close()
            await writer.wait_closed()
        except Exception:
            pass
        print("[bridge] Client disconnected; RFCOMM socket closed.")


async def main() -> None:
    parser = argparse.ArgumentParser(description="FreeBuds Neo WebSocket <-> RFCOMM Bridge")
    parser.add_argument("--mac", default=None, help="FreeBuds Neo MAC address")
    parser.add_argument("--channel", type=int, default=1, help="RFCOMM channel (default: 1)")
    parser.add_argument("--host", default="127.0.0.1", help="WebSocket bind host")
    parser.add_argument("--port", type=int, default=17420, help="WebSocket bind port")
    args = parser.parse_args()

    mac = args.mac or find_freebuds_mac()
    if not mac:
        print("Error: Could not auto-detect FreeBuds Neo. Pass --mac XX:XX:XX:XX:XX:XX", file=sys.stderr)
        sys.exit(1)

    server = await asyncio.start_server(
        lambda r, w: handle_client(r, w, mac, args.channel),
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
