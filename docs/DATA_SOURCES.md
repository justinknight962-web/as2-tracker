# Data sources and feasibility research (Phase 0)

Research date: 2026-12-20. Sources are listed at the end. Anything marked
"community" comes from fan sites and has **not** been verified by NCSOFT.
Re-check this file before enabling any live integration (Phase 7).

## Summary

| # | Topic | Finding | Decision for AS2 Tracker |
|---|-------|---------|-------------------------|
| 1 | Official AION 2 APIs | No public developer API, OAuth or data feed was found. NCSOFT publishes an official character search website (aion2.plaync.com); fan "armory" sites appear to scrape it. | **No official API provider.** Character data is entered manually. Users may store a link to their own official profile page. No scraping. |
| 2 | Publicly documented game data | Only patch notes, news and the character search site. Game data on fan sites is datamined or hand-collected. | No bundled game database. Users create their own records (quests, bosses, pets, items). |
| 3 | Combat logs | No official combat-log file or export was found. Every third-party AION 2 DPS meter found works by **capturing the game's network traffic** (Npcap driver) or by routing traffic through a tunnel. | **Live DPS is unavailable.** Packet capture is "unauthorised network interception", which the specification prohibits. The combat engine runs on demonstration data and on files in the documented AS2 Tracker import format. |
| 4 | Character information | Official character search website only. No API, no account linking. | Manual character profiles. Never ask for NCSOFT credentials. |
| 5 | Quest databases | No official or openly licensed quest database was found. | Manual quest tracker; users enter their own quests and objectives. No quest IDs are invented. |
| 6 | Map assets | Official maps are NCSOFT copyrighted assets. No openly licensed AION 2 map tiles were found. | No map imagery is shipped. Users import their own screenshot (personal use) or use the built-in blank demo grid. Live player location is **disabled**. |
| 7 | Regional differences | AION 2 runs separate Korean/Taiwanese and global (NA/EU) services with different patch timing. | Region and server are user settings. All rules (resets, limits) are configurable per user. |
| 8 | Reset schedules | Community sources disagree (for example 07:00 UTC vs other times for the daily reset; Wednesday for the weekly reset). No official statement was found. | **No reset schedule is hard-coded as verified.** A community-reported default is shown with an "Unverified" badge until the user confirms it, either by choosing a time or by typing the in-game countdown. |
| 9 | Terms of service | NCSOFT's rules (as quoted by several fan sites) prohibit unauthorised third-party programs, reverse engineering, and collecting other players' data. No permitted-tools list exists. | Only features that do not touch the game client, its memory, its files or its network traffic. |
| 10 | Anti-cheat | AION 2 runs kernel-level anti-cheat and has run several ban waves (bots, macros). Korean mouse-macro detection in Dec 2025 caused false positives. In May 2026 NCSOFT Korea warned against unauthorised DPS meters that record other players' damage (reported secondhand). | The app never interacts with the game process. We do not claim it is "ban-proof". |
| 11 | Overlay technologies | No statement from NCSOFT either way. Standard OS windows (always-on-top, layered/transparent) do not inject into the game. | Overlays are normal top-level OS windows created by Tauri. They work over windowed and borderless-windowed games; they cannot appear over exclusive fullscreen. Users are told overlays are at their own risk. |
| 12 | Screen recognition | No statement from NCSOFT. Reading pixels from the screen is less invasive than memory/packets but is still an unauthorised automated reading of the game and could misread data. | **Not implemented.** Listed as "Unavailable — not verified as permitted". |
| 13 | Open-source projects | Several AION 2 DPS meters are open source (for example SkeeveAN/Aion-DPS-Meter, harrynguon/Scarlet-Meter), all packet-capture based. Community calculators exist (sam-t-anderson/Aion-2-tools). | **No code, assets or data copied** from any of them. Mentioned here for research only. |
| 14 | Data redistribution | Datamined data and official images are NCSOFT property; fan sites rarely grant redistribution rights. | No third-party game data is redistributed. Everything in the database is created by the user or by the demo generator. |

## Community-reported values used as editable defaults

These appear in the Daily and Weekly Tasks templates. Each carries
`verification = "community"` in the database and shows an "Unverified" badge.
Users can change or delete every one of them.

| Item | Community value | Notes |
|------|-----------------|-------|
| Duty Missions | 5 per day, shared per server | Fan guides |
| Nightmare | 2 per day, can bank up to 14 | Fan guides |
| Shugo Festival | 3 keys per day | Fan guides |
| Daily Dungeon | 7 or 14 per week (sources disagree) | Default 7, editable |
| Ascension Trial | 3 per week | Fan guides |
| Exploration rewards | 7 per week per location | Fan guides |
| Weekly reset day | Wednesday | Fan guides |
| Daily reset time | Disputed | User must confirm |

The demo combat generator uses obviously fictional names ("Demo Daeva",
"Training Construct", "Demo Strike") so simulated numbers can never be
mistaken for real game data.

## What would be needed to enable a live provider (Phase 7)

A provider can be switched on only if **all** of these are true and documented
here with a link:

1. NCSOFT (or the regional publisher) publishes the data source or explicitly
   permits it.
2. It needs no packet capture, memory reading, injection, file modification or
   private endpoints.
3. It needs no game account password.
4. Its licence permits use by this application.

Until then the provider registry reports `Unavailable` with the reason.

## Sources

DPS meters and how they work:

- [SkeeveAN/Aion-DPS-Meter](https://github.com/SkeeveAN/Aion-DPS-Meter) and [aiondps.com/how-it-works](https://aiondps.com/how-it-works): passive Npcap capture
- [harrynguon/Scarlet-Meter](https://github.com/harrynguon/Scarlet-Meter)
- [aion2status.com — DPS meters and bans](https://aion2status.com/en/dps-meters/)
- [aion2status.com — Addons and plugins](https://aion2status.com/en/addons/)
- [aion2timers.com — Community tools](https://www.aion2timers.com/community-tools/)
- [aion2data.com/meter](https://aion2data.com/meter), [a2naki.com](https://a2naki.com/aion-2-dps-meter.html), [loyd.gg](https://loyd.gg/en/dps-meter), [aion2atlas.app](https://aion2atlas.app/dps-meter/)
- [questlog.gg app](https://questlog.gg/aion-2/en/app), [abysslogs.com](https://abysslogs.com/)
- [sam-t-anderson/Aion-2-tools](https://github.com/sam-t-anderson/Aion-2-tools)

Rules, bans and macros:

- [thegameswiki — Macros and third-party programs](https://thegameswiki.com/aion-2/wiki/macros-and-third-party-programs)
- [senseos.gg — Bans and account restrictions](https://senseos.gg/guides/aion-2/bans-account-restrictions/)
- [aion2.help — Macro ban policy](https://www.aion2.help/guide/macro-ban-policy)
- [aion2help.com — Account rules](https://aion2help.com/en/beginners/account-rules/)
- [timesaver.gg — Account restrictions (Nov 2026)](https://timesaver.gg/blog/aion-2-account-temporarily-restricted)
- [metaroad.gg — Korean community tools](https://metaroad.gg/aion2/getting-started/aion-2-tools-korean-community-uses)

Not checked directly: NCSOFT's own Operation Policy and EULA text. Read them
before relying on any third-party tool, including this one.
