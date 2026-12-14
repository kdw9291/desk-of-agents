# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.3.1] - 2026-12-14

### Fixed

- The settings menu has a fixed width with labels and controls in two aligned columns, so the photo "Fit" dropdown no longer sticks out of the menu. Long hints wrap between words.

### Changed

- The README starts with the commands to preview, install, run, update and uninstall.

## [0.3.0] - 2026-12-14

### Added

- Background photo for the office skin: choose a picture in settings and it shows through the office walls and floor. Adjust fit (fill or show all), blur, transparency (the photo fades toward white in the day theme and toward dark at night) and a pixelated look, or remove it. The kitchen skin keeps its grayscale look and does not use the photo.
- Recent history pages: 20 rows a page with previous/next, covering all 200 entries the server keeps (previously only the latest 50 were shown). While you look at page 2 or later, new entries do not push rows away; a button shows how many arrived and goes back to the latest.
- History kind filter: all, needs input, messages, ended & failed. It works together with the session filter.
- Resume from history: an ended session's latest "ended" row has a Resume button for as long as the server remembers the session (60 minutes), even after its desk is gone.
- Open and Resume buttons on each row of the session list, so keyboard and screen-reader users can open sessions too.

### Privacy

- The photo is shrunk in the browser to at most 1440 px on the long side and re-encoded as WebP (JPEG where WebP is unavailable). Only that copy is kept, in this browser's localStorage; the original file, its name and path, and photo metadata such as location are not kept, and nothing is sent to the server. The Content Security Policy is unchanged.

## [0.2.0] - 2026-12-11

### Added

- Click a desk to open its session on Windows and macOS: bring a running terminal session's window to the front, bring the Claude desktop app forward for its sessions, or resume an ended session in a new window. macOS uses Terminal and iTerm2 (down to the tab), and brings Warp or cmux forward (app only). The tooltip says what a click will do, and failures are shown at the bottom of the page.
- The collector also sends the session's process number and launch type (`CLAUDE_PID`, `CLAUDE_CODE_ENTRYPOINT`), both format-checked.

### Changed

- An ended session's desk stays for a minute instead of 10 seconds, so there is time to click it and resume. The demo keeps 10 seconds.
- `npm publish` builds, runs the tests and checks the package contents first (`prepublishOnly`).

### Security

- `POST /api/open` needs a same-origin request, a page token that changes on every server start, and a session the server knows. System programs are called by absolute path (`osascript` and `open` on macOS); only a UUID session id and an integer process number reach the command, and the folder is passed as the working directory. The demo never opens windows.

## [0.1.0] - 2026-12-10

First public release.

### Added

- Local dashboard server on 127.0.0.1 with Server-Sent Events, no runtime dependencies.
- Async command hook collector for 15 Claude Code hook events. It always exits 0 and prints nothing, so Claude Code is never blocked when the dashboard is off.
- Session state from recorded facts and a fixed priority: working, needs input, done, idle, failed, unknown (stale) and ended (including vanished processes).
- Reconciler that reads `claude agents --json` every 10–60 seconds to correct states hooks cannot report.
- Snapshot persistence for 24 hours; restored sessions show as unknown until they report again.
- Messages between sessions: flights, replies, failed sends, unanswered piles with counts, "cannot reply" when a peer ended, hover links and an off-screen door.
- Office skin with day and night themes, and the grayscale **Black & White Kitchen** skin (ticket rail, cooking verbs, cooling plates, helpers, judging table).
- Settings for skin, theme, language (English/Korean), sort order and hidden sessions; tooltips, click-to-focus, screen-reader announcements and a recent-history list.
- Optional needs-input alerts: a browser notification and a short sound when a session starts waiting for you (sound only while the dashboard tab is in view).
- `install` / `uninstall` that keep other hooks, write a backup first, never register twice, and support `--dry-run`.
- `demo` command with fake sessions and messages.
- CI on Ubuntu, Windows and macOS with Node 22 and 24; a package-content check that allows only `dist/`, the READMEs and `LICENSE`.

[0.3.1]: https://github.com/kdw9291/desk-of-agents/releases/tag/v0.3.1
[0.3.0]: https://github.com/kdw9291/desk-of-agents/releases/tag/v0.3.0
[0.2.0]: https://github.com/kdw9291/desk-of-agents/releases/tag/v0.2.0
[0.1.0]: https://github.com/kdw9291/desk-of-agents/releases/tag/v0.1.0
