#!/usr/bin/env python3
"""
Direct binary btsnoop decoder for Huawei 0x5A (MDN/MBB) RFCOMM frames.
Parses btsnoop_hci.log / btsnoop_hci.cfa without needing Wireshark or tshark.
"""
import argparse
import datetime
import os
import struct
import sys
from collections import defaultdict

BTSNOOP_MAGIC = b"btsnoop\x00"
# Microseconds between 0000-01-01 and 1970-01-01 (Unix epoch)
BTSNOOP_EPOCH_OFFSET_US = 0x00DCDDB30F2F8000


def crc16_xmodem(data: bytes) -> int:
    crc = 0x0000
    for byte in data:
        crc ^= byte << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return crc


def format_ts(ts_us: int) -> str:
    unix_us = ts_us - BTSNOOP_EPOCH_OFFSET_US
    if unix_us < 0:
        return "00:00:00.000"
    dt = datetime.datetime.fromtimestamp(unix_us / 1_000_000, tz=datetime.timezone.utc).astimezone()
    return dt.strftime("%H:%M:%S.") + f"{dt.microsecond // 1000:03d}"


def parse_tlvs(data: bytes) -> list[tuple[str, str]]:
    tlvs: list[tuple[str, str]] = []
    idx = 0
    while idx + 2 <= len(data):
        t = data[idx]
        length = data[idx + 1]
        idx += 2
        # Huawei varint length support if high bit is set
        if length & 0x80:
            if idx >= len(data):
                tlvs.append((f"0x{t:02X}", data[idx - 1:].hex(" ")))
                break
            length = ((length & 0x7F) << 7) | (data[idx] & 0x7F)
            idx += 1
        if idx + length > len(data):
            tlvs.append((f"0x{t:02X}(trunc)", data[idx:].hex(" ")))
            break
        val = data[idx : idx + length]
        tlvs.append((f"0x{t:02X}", val.hex(" ")))
        idx += length
    return tlvs


def extract_5a_frames(payload: bytes) -> list[tuple[str, list[tuple[str, str]], bytes]]:
    frames = []
    i = 0
    n = len(payload)
    while i <= n - 8:
        if payload[i] == 0x5A and payload[i + 3] == 0x00:
            plen = (payload[i + 1] << 8) | payload[i + 2]
            tlen = 3 + plen + 2
            if 3 <= plen <= 1024 and i + tlen <= n:
                frame = payload[i : i + tlen]
                expected_crc = (frame[-2] << 8) | frame[-1]
                if crc16_xmodem(frame[:-2]) == expected_crc:
                    cmd_hex = frame[4:6].hex().upper()
                    tlvs = parse_tlvs(frame[6:-2])
                    frames.append((f"0x{cmd_hex}", tlvs, frame))
                    i += tlen
                    continue
        i += 1
    return frames


def parse_btsnoop(path: str, include_logs: bool = False) -> list[dict]:
    records = []
    with open(path, "rb") as f:
        header = f.read(16)
        if len(header) < 16 or header[:8] != BTSNOOP_MAGIC:
            raise ValueError(f"{path} is not a valid btsnoop file (header={header[:8]!r})")
        version, datalink = struct.unpack(">II", header[8:16])
        if version != 1:
            raise ValueError(f"Unsupported btsnoop version {version} in {path}")

        while True:
            rec_hdr = f.read(24)
            if len(rec_hdr) < 24:
                break
            orig_len, incl_len, flags, drops, ts_us = struct.unpack(">IIIIQ", rec_hdr)
            data = f.read(incl_len)
            if len(data) < incl_len:
                break

            direction = "TX" if (flags & 1) == 0 else "RX"
            frames = extract_5a_frames(data)
            for cmd, tlvs, raw in frames:
                if not include_logs and cmd == "0x0A0D":
                    continue
                records.append({
                    "ts": format_ts(ts_us),
                    "ts_us": ts_us,
                    "dir": direction,
                    "cmd": cmd,
                    "tlvs": tlvs,
                    "raw": raw.hex(" "),
                    "file": os.path.basename(path),
                })
    return records


def main() -> None:
    parser = argparse.ArgumentParser(description="Decode Huawei 0x5A frames from btsnoop files.")
    parser.add_argument("files", nargs="+", help="Path(s) to btsnoop_hci.log / .cfa files")
    parser.add_argument("--out", default=None, help="Output file path for chronological log")
    parser.add_argument("--include-logs", action="store_true", help="Include noisy 0x0A0D diagnostic logs")
    args = parser.parse_args()

    all_records = []
    for path in args.files:
        try:
            recs = parse_btsnoop(path, include_logs=args.include_logs)
            print(f"Parsed {path}: {len(recs)} valid 0x5A frames")
            all_records.extend(recs)
        except Exception as e:
            print(f"Error parsing {path}: {e}", file=sys.stderr)

    all_records.sort(key=lambda r: r["ts_us"])

    lines = []
    summary = defaultdict(lambda: {"TX": 0, "RX": 0, "tlvs": set()})
    for r in all_records:
        tlv_str = ", ".join(f"{t}:[{v}]" for t, v in r["tlvs"])
        lines.append(f"[{r['ts']}] {r['dir']} CMD={r['cmd']} TLVs=[{tlv_str}] RAW={r['raw']}")
        summary[r["cmd"]][r["dir"]] += 1
        if len(summary[r["cmd"]]["tlvs"]) < 12:
            summary[r["cmd"]]["tlvs"].add(tlv_str)

    if args.out:
        with open(args.out, "w", encoding="utf-8") as out_f:
            out_f.write("\n".join(lines) + ("\n" if lines else ""))
        print(f"Wrote {len(lines)} decoded frames to {args.out}")

    print("\n=== COMMAND SUMMARY ===")
    if not summary:
        print("No valid 0x5A frames found.")
        return

    for cmd in sorted(summary.keys()):
        info = summary[cmd]
        print(f"{cmd} | TX={info['TX']:3d} RX={info['RX']:3d}")
        for pat in sorted(info["tlvs"]):
            print(f"    TLV: [{pat}]")


if __name__ == "__main__":
    main()
