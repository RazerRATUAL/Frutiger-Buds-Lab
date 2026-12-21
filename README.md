# HUAWEI FreeBuds Neo Companion App

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Svelte 5](https://img.shields.io/badge/Svelte_5-FF3E00?style=for-the-badge&logo=svelte&logoColor=white)
![Python 3](https://img.shields.io/badge/Python_3-3776AB?style=for-the-badge&logo=python&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![DaisyUI](https://img.shields.io/badge/DaisyUI-5A0EF8?style=for-the-badge&logo=daisyui&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=for-the-badge&logo=vite&logoColor=white)

Cross-platform **Web** companion app for the **HUAWEI FreeBuds Neo**, bringing **HUAWEI Audio Connect** feature parity and bi-directional **Phone ↔ Desktop** settings sync to PC.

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
- Built with **Svelte 5**, **Tailwind CSS v4**, and **DaisyUI v5** in an ultra-transparent crystal-glass **Frutiger Aero** aesthetic with a soft palette sampled directly from the earbuds (`Pearl Rose`, `Champagne-Ivory`, `Dewy Pistachio`).
- Clean **5-tab** layout: **Overview** (L/R/Case battery rings, live in-ear detection, ANC/Awareness controls), **Sound** (10-band custom EQ curve, Spatial Audio, LDAC/AAC priority, low-latency mode), **Gestures**, **Devices** (dual-device multipoint), and **Settings** (connection, wear detection, voice language, plus a collapsible `0x5A` Debug Console).

## How the Bluetooth Bridge & Sync Work

```mermaid
flowchart LR
    Web["Web App (Svelte 5 + @freebuds/protocol)"]
    Bridge["Local Python Bridge (tools/rfcomm-bridge/bridge.py)"]
    Buds["HUAWEI FreeBuds Neo (Onboard NVRAM)"]
    Phone["Phone (HUAWEI Audio Connect)"]

    Web <-->|"ws://127.0.0.1:17420 (binary 0x5A frames)"| Bridge
    Bridge <-->|"Bluetooth Classic SPP / RFCOMM Ch 1"| Buds
    Web -.->|"Optional: Web Serial API (Chromium)"| Buds
    Buds <-->|"Multipoint live push & sync"| Phone
```

- **Bluetooth Classic SPP (`0x5A` Protocol):** FreeBuds Neo speaks a proprietary binary TLV protocol (`[0x5A][len][0x00][cmd][TLVs][CRC16-XMODEM]`) over **Bluetooth Classic SPP / RFCOMM Channel 1** (`00001101-0000-1000-8000-00805F9B34FB`), not BLE GATT. All framing, CRC-16, and feature codecs live in `packages/protocol`.
- **Zero-Dependency Local Bridge (`tools/rfcomm-bridge/bridge.py`):** Because browsers cannot open raw Linux Bluetooth sockets directly, the Python 3 stdlib bridge auto-discovers your paired FreeBuds Neo via `bluetoothctl`, holds a single shared `AF_BLUETOOTH` RFCOMM Channel 1 socket, and relays binary frames to the web app over `ws://127.0.0.1:17420` (with a 2-second grace window so page refreshes/HMR reconnect cleanly).
- **Web Serial Fallback & Demo Mode:** Chromium browsers can also talk to the SPP profile directly via `navigator.serial` (`packages/transport-webserial`), or run **Demo Mode** without hardware connected.
- **Automatic Phone ↔ Desktop Sync:** Settings are stored in the earbuds' onboard NVRAM. Over dual-device multipoint, changes made on your phone (or via earbud gestures) emit live event frames (`0x0127`, `0x2B2A`, `0x2B36`, `0x2B4A`, `0x2BB4`) straight to the desktop app with no cloud account needed.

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


