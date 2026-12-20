# Feature feasibility matrix

Legend for the data source of each feature:

- **Manual**: the user types it in.
- **Import**: the user loads a CSV or JSON file in a documented AS2 Tracker format.
- **Demo**: simulated by the demonstration provider, always labelled "Demo".
- **Unavailable**: no permitted source exists. The UI says so; nothing is faked.
- **Live**: read automatically from the game or an official API. **No feature is Live** (see DATA_SOURCES.md).

Build status is tracked in PROGRESS.md.

| Section | Feature | Live | Manual | Import | Demo | Notes |
|---|---|---|---|---|---|---|
| Dashboard | Widgets, reset countdowns, summaries | – | ✓ | ✓ | ✓ | Every widget shows a source badge (Manual / Imported / Demo). |
| Live DPS Meter | Real-time DPS from the game | **Unavailable** | – | – | ✓ | Every known method needs packet capture or memory reading. |
| Live DPS Meter | Personal / party bars, rolling DPS, sorting | – | – | ✓ | ✓ | Works on demo events and imported logs. |
| Combat History | Save, search, filter, notes, tags, favourites, CSV/JSON export | – | ✓ | ✓ | ✓ | |
| Combat analytics | DPS-over-time, skill breakdown, crit stats, compare encounters | – | – | ✓ | ✓ | No causal claims about gear. |
| Quest Tracker | Quest records, objectives, chains, statuses | – | ✓ | ✓ | – | No quest database is shipped (none is licensed). |
| Quest Tracker | Automatic quest detection | **Unavailable** | – | – | – | Would need screen reading or memory reading. |
| Quest routing | Route suggestions | – | ✓ | – | – | Uses the user's own marker coordinates only. Never moves the character. |
| Interactive Map | Zoom, pan, markers, categories, completion, clustering | – | ✓ | ✓ | ✓ | Map image supplied by the user or the blank demo grid. |
| Interactive Map | Live player position | **Unavailable** | ✓ (pick a point) | – | – | Disabled by specification. |
| Pet Tracker | Pets, ownership, attempts, farming calculator | – | ✓ | ✓ | – | No drop rates are shipped; estimates come from the user's own attempts. |
| Collections | Collections, cubes, progress, bulk edit, undo | – | ✓ | ✓ | – | |
| Boss Tracker | Spawn timers, kills, notifications | **Unavailable** (official schedules) | ✓ | – | – | Timers come from the user's own observations and are labelled "Estimate". |
| Dungeon Tracker | Runs, times, loot, limits | – | ✓ | – | – | Entry limits are user-configured. |
| Farming Tracker | Sessions, pause/resume, profit, Kina/h | – | ✓ | ✓ | – | Formulas in DATABASE.md. |
| Economy | Watchlist, prices, transactions, margins | **Unavailable** (market data) | ✓ | ✓ (CSV) | – | Never buys or sells anything. |
| Character Profiles | Characters, switch, archive, export/import | **Unavailable** (account link) | ✓ | ✓ | – | No password is ever requested. |
| Build Planner | Builds, gear slots, compare, export/import | – | ✓ | ✓ | – | No damage formulas; descriptive comparison only. |
| Daily and Weekly Tasks | Checklist, resets, per-character, history | – | ✓ | – | – | Reset schedule must be confirmed by the user. |
| Overlay Manager | Transparent always-on-top windows, click-through, profiles | – | ✓ | – | ✓ | Standard OS windows. Not shown over exclusive fullscreen. |
| Keyboard shortcuts | App-only global shortcuts | – | ✓ | – | – | Never send keys or clicks to the game. |
| Notifications | Desktop + in-app centre, DND, history | – | ✓ | – | – | |
| Screen recognition | OCR of the game window | **Unavailable** | – | – | – | Not verified as permitted. |
| Updates | Signed automatic updates | – | – | – | – | Needs a signing key and release host owned by the publisher. See DEVELOPMENT.md. |

## Provider registry (as shipped)

| Provider ID | Name | Status | Capabilities |
|---|---|---|---|
| `manual` | Manual entry | Available | Everything except live combat |
| `demo` | Demonstration data | Available | Combat events (fictional names) |
| `import-json` | AS2 Tracker JSON import | Available | Combat logs, characters, builds, all data |
| `import-csv` | AS2 Tracker CSV import | Available | Combat events, market prices, farming sessions |
| `official-api` | Official NCSOFT API | Unavailable | None published |
| `combat-log` | Game combat log | Unavailable | No log file is produced by the game |
| `screen-recognition` | Screen recognition | Unavailable | Not verified as permitted |
| `packet-capture` | Network capture | Prohibited | Unauthorised network interception |
