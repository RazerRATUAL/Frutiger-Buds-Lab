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

