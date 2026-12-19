# Prototype verification

Passed in the development sandbox:
- TypeScript type checking and Vite production bundle.
- Browser preview smoke test: add, search, edit, reload persistence, delete, statistics, settings navigation; no browser page errors.
- Rust core: SQLite insert/normalization, ADIF parser/round-trip, TCI message parser, simulated two-receiver TCI WebSocket connection.
- Source archive integrity checked after packaging.

Not tested: native Tauri IPC integration, native installers and physical FlexRadio operation, or interoperability with third-party logbook files beyond the basic parser test. Linux sandbox does not have the required GTK/WebKitGTK development libraries. The CI workflow is supplied but has not been run on GitHub yet.

Run on your desktop:
```sh
npm ci
npm run tauri dev
```
Then connect to a running AetherSDR TCI server as described in README.md.
