# Security

## Game safety boundary

AS2 Tracker is a companion app, not a game tool. These rules are enforced by
design, and every change is reviewed against them (see [AGENTS.md](../AGENTS.md)):

| Never | How it is kept out |
|---|---|
| Read, write or scan game memory; inject DLLs | No code opens other processes. No Windows process or debugging APIs are used. |
| Capture, proxy or change network traffic | No packet-capture library (Npcap, WinDivert, pcap) is a dependency. The app makes no network requests of its own. |
| Read or modify game files | The app only touches its own data folder and files the user picks in a dialog. |
| Send keyboard or mouse input to the game | No input-synthesis API is used. Global shortcuts only run app actions such as toggling an overlay. |
| Automate movement, combat, gathering or quests | Nothing in the app acts in the game. The quest "route" is a list for the user to read. |
| Bypass or probe anti-cheat | Not attempted. Overlays are ordinary OS windows. |
| Ask for game credentials | There is no login. Character profiles are typed in by the user. |

Even so, the app cannot promise you will never be banned, and it never
says so. NCSOFT has not published a list of permitted tools.

## Threat model

| Asset | Threat | Mitigation |
|---|---|---|
| Local database | Malformed or hostile import file | Size limits (50 MB data files, 40 MB images), extension checks, JSON string-length limits (20,000 characters), number range checks, a preview before anything is written, one transaction per import, a database backup before replace-imports. |
| Local database | Corruption or crash mid-write | SQLite WAL mode, transactions, automatic daily backups (7 kept by default), integrity check on start, and recovery from the newest good backup with the damaged file kept aside. |
| Local database | Opening with an older app version | A database with a newer schema is refused instead of being damaged. |
| Webview | Script injection via stored text | React escapes all text. No `dangerouslySetInnerHTML`. A strict Content-Security-Policy (`script-src 'self'`, no remote connections). Prototype freezing is off (see Permissions). |
| Webview | Malicious links | Only `https://` links are stored or opened, and they open in the system browser. |
| Overlay windows | Abuse of window APIs | Overlays get only the move and resize permissions they need (`capabilities/overlay.json`). |
| File system | Path traversal in generated names | Generated file names are checked to contain no separators or `..`. Map images are copied into the app's own `maps` folder, and the asset protocol is limited to that folder. |
| Updates | Tampered update | No auto-updater ships until a signing key and release host exist (see ROADMAP). |

## Permissions

- **Windows installer:** per-user install (`installMode: currentUser`), so no
  administrator rights are needed.
- **Tauri capabilities:** the main window may use core APIs, notifications,
  and the open/save/message dialogs. Overlay windows may only start dragging
  and resizing themselves. No shell, HTTP or file-system plugin is exposed
  to the web view; file access goes through validated Rust commands.
- **Network:** none. The CSP's `connect-src` allows only Tauri IPC.
- **`freezePrototype` is off.** Tauri can freeze JavaScript's built-in
  prototypes to blunt prototype-pollution attacks, but the chart and map
  libraries assign properties that a frozen `Object.prototype` forbids, which
  crashed six sections in the desktop build (found by the desktop smoke
  test). The remaining protections are the strict CSP (`script-src 'self'`,
  no remote content), no network access, and validation of all input in Rust.

## Secrets

The app stores no secrets. It has no API keys, tokens or passwords. Logs
contain no personal data beyond what you type into error-producing fields.
The diagnostics summary is shown to you before you copy it.

## Reporting a problem

Open a private security advisory on the repository, or contact the
maintainers privately. Please do not post exploit details in public issues.
