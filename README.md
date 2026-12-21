# HUAWEI FreeBuds Neo Companion App

Cross-platform **Web (Web Serial PWA)** and **Lightweight Native Desktop (Tauri v2 + Rust)** companion app for the **HUAWEI FreeBuds Neo**, targeting full **Huawei Audio connect** feature parity and bi-directional **Phone - Desktop** settings sync.

## First Part - importing the features from the phone app to the desktop app
13 feature groups have been **live-verified** against real FreeBuds Neo hardware (`HarmonyOS 7.0.0.298(F003H003C90)`, Bluetooth Classic SPP / RFCOMM Channel 1):
- Device Info (`0x0107`) & Live L/R/Case Battery (`0x0108` / `0x0127`)
- Noise Control (`0x2B2A` / `0x2B04`: ANC / Off / Awareness + sub-modes)
- In-Ear State (`0x2B25` / `0x2B03`) & Smart Wear Detection (`0x2B11` / `0x2B10`)
- Equalizer & 10-Band Custom EQ (`0x2B4A` / `0x2B49`)
- Spatial Audio (`0x2BB4` feature `0x18`), Conversation Awareness (`27`), Single-Bud ANC (`5`)
- Sound Quality Priority (`0x2BA3` / `0x2BA2`) & Low-Latency Game Mode (`0x2B6C`)
- Dual-Device Multipoint (`0x2B2F` / `0x2B2E` / `0x2B31` / `0x2B32` / `0x2B33` / `0x2B36`)
- Gestures: Double-Tap, Triple-Tap, Long-Tap, ANC Cycle, Swipe
- Voice Prompt Language (`0x0C02` / `0x0C01`)

## Second Part - Web Companion App (Frutiger Aero + DaisyUI)
- Built with **Svelte 5**, **Tailwind CSS v4**, and **DaisyUI v5** in a Nebula Pink Frutiger Aero theme matching the earbuds.
- Live hardware sync over a zero-dependency Python WebSocket ↔ `AF_BLUETOOTH` RFCOMM bridge (`tools/rfcomm-bridge/bridge.py`) or Web Serial API (`navigator.serial`).
- Full 6-tab companion experience: **Overview** (L/R/Case battery rings, in-ear detection, ANC/Awareness controls), **Sound & EQ** (10-band custom curve + Spatial Audio + LDAC priority), **Gestures**, **Multipoint**, **Smart & Device**, and **0x5A Debug Console**.

## How to Run Locally
```bash
npm install
npm run bridge   # Terminal 1: native Linux RFCOMM bridge
npm run dev      # Terminal 2: open http://localhost:5173
```

Run the protocol test suite:
```bash
npm test
```


