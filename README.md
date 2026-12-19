# AetherLog

A native cross-platform amateur-radio logbook prototype. Rust handles persistence, ADIF, and radio state. Tauri 2 hosts a React + TypeScript interface in the system WebView; no HTTP server or Node runtime is needed for the installed desktop application.

## First milestone

- Local SQLite logbook: add, edit, delete and search amateur-radio contacts.
- Live UTC clock and date/time entry, frequency, band, mode, RST reports, operator, grid, and notes.
- Searchable contact history with band and mode filters, prior-contact count, daily totals and breakdowns.
- Read-only TCI WebSocket connection to AetherSDR: frequency and modulation for each announced receiver.
- Basic ADIF import and export, with duplicate detection (callsign, timestamp, frequency and mode).
- Browser preview with fictional sample records; **not** shared with the desktop logbook.

Feature inspiration: [Wavelog logging](https://docs.wavelog.org/user-guide/logbook/logging/), [Log4OM integrations](https://www.log4om.com/integrated/), and the [AetherSDR TCI interface](https://github.com/aethersdr/AetherSDR/blob/main/docs/user/docs/tci-server.md). Original interface, no copied application code or assets.

## Development

Install Node.js 24 LTS (or a compatible current Node), Rust stable and [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/).
On Windows install Visual Studio Build Tools with the Desktop development with C++ workload and Microsoft Edge WebView2 Runtime. Linux additionally needs WebKitGTK 4.1 development libraries. On macOS install Xcode command-line tools.

```sh
npm ci
npm run tauri dev
```

Browser UI preview only:

```sh
npm run dev
# open http://127.0.0.1:1420
```

Release build for the current platform:

```sh
npm run tauri build
```

Installers appear under `src-tauri/target/release/bundle/`. GitHub Actions is configured to build Windows, Linux and macOS artifacts once a repository is created. The prototype does not have code-signing certificates or notarization.

## Connect your Flex station

1. Start AetherSDR and connect to the FlexRadio.
2. Enable the **TCI Server** applet; confirm port 50001.
3. Launch AetherLog, open **Radio setup**, enter the host of the computer running AetherSDR and port 50001, and select **Connect**.
4. Return to Logbook and select a receiver. When **Follow radio** is checked, frequency and mode populate from the receiver. Typing frequency manually turns off following.
5. Enter a callsign and the rest of the QSO details. Update date/time using **Now** if required. Click **Log QSO**. The application never transmits or tunes the radio in this milestone.

## Data and limitations

The desktop SQLite database lives in Tauri's per-user application data directory (`logbook.sqlite`). Export ADIF regularly as a portable backup. The browser preview uses localStorage only; sample records are not real contacts. Do not use preview for an actual logbook.
ADIF exchange currently covers basic QSO fields, requires FREQ in MHz, and uses the UTF-8 character count; unsupported extra fields (QSL status, awards, custom fields, station profiles) are not retained, so keep original ADIF archives. Imports validate the entire file in one transaction and skip exact matches. Export is explicit; point AetherSDR's ADIF watcher at an exported copy and re-export to refresh its worked-status coloring.
The prototype is not yet validated on a real Flex station. The simple band map is a display label, not a regulatory band-plan validator. No callsign lookup, live DX cluster, award or QSL synchronization yet. No automatic reconnect.

## Tests

```sh
npm run build
cargo test --manifest-path src-tauri/Cargo.toml --no-default-features --lib
```

Core tests do not require desktop system libraries. Optional browser smoke test:
```sh
pip install playwright
# Run npm run dev in another terminal, and point CHROMIUM_PATH at Chromium
python tests/preview_smoke.py
```

Next milestones: QRZ lookups, station profiles, automatic radio reconnect, ADIF watcher and automatic export, worked-before by band/mode, geographic map and DXCC awards, WSJT-X integration and confirmation services.
