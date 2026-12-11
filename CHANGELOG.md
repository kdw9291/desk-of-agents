# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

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

[0.1.0]: https://github.com/kdw9291/desk-of-agents/releases/tag/v0.1.0
