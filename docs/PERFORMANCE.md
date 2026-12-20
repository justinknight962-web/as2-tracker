# Performance

Only measured numbers are recorded here, with how they were measured.
Measured on 2026-12-20, release build 0.1.0.

## Targets from the specification

| Target | Status |
|---|---|
| Idle memory under 200 MB (Windows 11) | **Not measured on Windows.** On Linux (below) the target is **not met**. |
| Start-up about 3 s | Met on Linux (about 1.4 s to a painted dashboard). Not measured on Windows. |
| Lazy loading | Done: every section, the overlay app, charts and the map are separate chunks. |
| Virtualised tables | Done: 5,000 fights render 27 DOM rows (below). |
| Performance modes | Done: meter refresh 0.1 s / 0.25 s / 1 s. Effect on CPU not measured. |

## Measurements

### Desktop app (Linux)

Environment: release binary, Ubuntu 24.04 container, Xvfb virtual display
with software rendering (no GPU), WebKitGTK 2.52. Memory is PSS (shared
pages split fairly) summed over the app and all its WebKit processes,
measured with `/proc/<pid>/smaps_rollup`. Script:
`e2e-desktop/measure.py`.

| Scenario | Painted UI after | Memory (PSS, all processes) |
|---|---|---|
| First launch, setup screen, no overlays, 8 s idle | 5.5 s (includes creating the database and the first desktop-portal start) | 375 MB (app 105, web 250, network 20) |
| Second launch, dashboard, PvE profile (DPS and Daily overlays open), 60 s idle, run 1 | 1.49 s | 708 MB (app 92, main web 305, 2 overlay webs 145 + 149, network 17) |
| Same, run 2 | 1.39 s | 673 MB (app 91, main web 272, 2 overlay webs 145 + 148, network 17) |

Notes:

- WebKitGTK gives every overlay window its own web process (about 145 MB
  each here), so each open overlay costs much more than its size suggests.
- Software rendering keeps graphics buffers in ordinary memory, which
  inflates these numbers. WebView2 on Windows behaves differently, so these
  figures cannot be used to predict Windows memory.

### Release artifacts (Linux)

| Item | Size |
|---|---|
| `as2-tracker` binary | 12.3 MB |
| `.deb` package | 4.81 MiB |
| Windows `as2-tracker.exe` (MinGW cross-build) | 9.2 MB |
| Windows NSIS installer (MinGW cross-build, unsigned) | 3.07 MiB |
| Front-end assets (all JS and CSS) | 1,467 kB raw; largest chunks: charts 457 kB (128 kB gzip), main 315 kB (100 kB gzip), Leaflet 148 kB (43 kB gzip) |

### Combat engine

`cargo test --release --lib large_history -- --nocapture`: ingesting and
summarising **200,000 events** (4 actors, 17 skills) took **231 ms** in a
release build and 639 ms in a debug build.

### Large history list (browser preview)

Chromium (Playwright), 5,000 saved fights, opening Combat History from the
dashboard:

| Measure | Result |
|---|---|
| First open (includes loading the page's code) | 823 ms |
| Later opens | 87 ms, 77 ms |
| Table rows in the DOM | 27 (virtualised) |
| Scroll from top to the last row | 62 ms |
| JS heap afterwards | 48 MB |

## Still to measure

- Memory and start-up on Windows 11 with WebView2 (KNOWN_ISSUES.md checklist, step 10).
- CPU use with the meter running in each performance mode.
- Memory with all eight overlays open.

## Ideas if Windows memory is also too high

Not implemented, listed for whoever measures next: show several overlays in
one window, close overlay windows instead of hiding them when not needed
(already the case), and lower the meter refresh rate while the main window is
minimised.
