# desk-of-agents

[![CI](https://github.com/kdw9291/desk-of-agents/actions/workflows/ci.yml/badge.svg)](https://github.com/kdw9291/desk-of-agents/actions/workflows/ci.yml)

A local pixel-art office that shows the live state of every Claude Code session on your machine, and the messages they send each other.

[한국어](https://github.com/kdw9291/desk-of-agents/blob/main/README.ko.md)

![Office skin](https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/office.gif)

When you run several Claude Code sessions at once, it is hard to tell which one is working, which one is waiting for you, and which one just finished. Messages sent between sessions (`SendMessage`) are even harder to follow. desk-of-agents gives each session a desk, shows its state at a glance, and animates messages between desks.

## Quick start

Requires Node.js 22 or later.

```sh
npx desk-of-agents demo        # preview with fake sessions; installs nothing
npx desk-of-agents install     # register hooks in ~/.claude/settings.json
npx desk-of-agents             # start the dashboard at http://127.0.0.1:47821/
npx desk-of-agents uninstall   # remove the hooks and the collector
```

- `install` copies a small collector script to `~/.desk-of-agents/collector.mjs` and adds async command hooks for 15 events. Your other settings and hooks are kept, a backup (`settings.json.desk-of-agents-<time>.bak`) is written first, and running it twice changes nothing. Add `--dry-run` to see what would change.
- Sessions you open after `install` show up on the dashboard. The hooks run in the background, so Claude Code is not slowed down or blocked when the dashboard is not running.
- Options: `--port <port>` (default 47821, remembered), `--no-open` (don't open a browser).

## What you see

| State       | Meaning                                                                                                           |
| ----------- | ----------------------------------------------------------------------------------------------------------------- |
| Working     | A turn or a background task is running. The bubble shows the current tool and target                              |
| Needs input | Claude is waiting for you (permission prompt or question). The wait time grows on the name tag                    |
| Done        | A turn finished in the last 3 minutes                                                                             |
| Idle        | Nothing running                                                                                                   |
| Failed      | The last turn ended with an API error (rate limit and so on)                                                      |
| Unknown     | No news for 30 minutes while it should be busy, or just restored after a restart. Shown faded instead of guessing |
| Ended       | The session closed. "Away" means its process vanished without a normal exit                                       |

- **Subagents** stand next to their session's desk.
- **Messages** fly between desks. Unanswered ones pile up as notes on the receiver's desk with a count; hover a desk to see who is waiting on whom. A message to a session that is not on screen goes through the door.
- **Needs-input alerts**: turn on "Needs-input alerts" in settings to get a browser notification and a short sound when a session starts waiting for you. If you are looking at the dashboard tab, you only hear the sound. The dashboard tab must stay open.
- **Click a desk to open the session** (Windows, macOS): a running terminal session's window comes to the front, a session in the Claude desktop app brings the app forward, and an ended session resumes with `claude --resume` in a new window. Hover a desk to see what a click will do. An ended session's desk stays for a minute so you can click it. On Windows, Windows Terminal brings the window forward but cannot pick the tab. On macOS, Terminal and iTerm2 are supported down to the tab, Warp and cmux bring their app forward without picking the tab, ended sessions resume in a new Terminal window, and other terminals are not supported. The first click asks for automation permission, and macOS asks on behalf of the terminal app the dashboard was started from, so starting it from a different terminal asks again.
- **Open from the list**: each session row has an Open (or Resume) button that does the same as clicking its desk, so you can also use the keyboard or a screen reader.
- **Recent history** below the office: 20 rows a page, filtered by session and by kind (needs input, messages, ended & failed). An ended session can be resumed from its history row for an hour, even after its desk is gone.
- **Background photo** (office skin): pick a picture in settings to put it behind the office. Fit, blur, transparency and a pixelated look are adjustable. The photo is shrunk to 1440 px and kept only in this browser; it is never sent to the server.
- **Settings (⚙)**: skin, day/night theme, Korean/English, alerts, background photo. Sort and hide are on the session list.

### Skins

The same state model can be drawn as an office or as **Black & White Kitchen**, a grayscale kitchen where chefs cook, orders travel along a ticket rail, and finished plates stack up on the judging table. Switching skins keeps every state and animation in place. See the [office ↔ kitchen mapping](https://github.com/kdw9291/desk-of-agents/blob/main/docs/skins.md).

![Kitchen skin](https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/kitchen.gif)

### Night theme

<p>
  <img src="https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/office-night.png" alt="Office at night" width="49%">
  <img src="https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/kitchen-night.png" alt="Kitchen at night" width="49%">
</p>

## Design

```mermaid
flowchart LR
  CC[Claude Code hooks] -- async command hook --> COL[collector.mjs]
  COL -- HTTP + token --> SRV[local server 127.0.0.1]
  AG[claude agents --json] -- every 10-60 s --> SRV
  SRV --> CORE[facts → derived state]
  CORE -- SSE --> WEB[browser: scene model → skin]
```

- **Facts first, state second.** Hook events only record facts: open turn, running tool, pending permission, background tasks, failure, end. The state is then computed from those facts by a fixed priority: ended → unknown → needs input → working → failed → idle/done. A missed or reordered event (an Esc interrupt, a denied permission, a `Stop` that is not really the end) cannot leave a session stuck in a wrong state, because nothing depends on the order of transitions.
- **Hooks plus a reconciler.** Some cases never produce a hook event (Esc, prompts that appear after approval, crashes). A reconciler reads `claude agents --json` every 10–60 seconds and corrects them.
- **Hooks that never get in the way.** The collector is an async command hook. It always exits 0, prints nothing, and finishes even when the dashboard is off.
- **Skins are strategies.** The browser turns the server view into a skin-independent scene model; a skin only draws it. Skins cannot import state logic or each other (enforced by ESLint), so the kitchen skin is a pure drawing layer.
- **Built from measurements.** Behaviour the documentation does not pin down (message format, interrupt events, permission timing) was measured with a hook logger first, and those scenarios are kept as tests.
- **No runtime dependencies.** `node:http`, Server-Sent Events and Canvas only.

## Privacy and security

- The server listens on 127.0.0.1 only and makes no outside requests. Hook data never leaves your machine.
- The collector forwards only a whitelist of fields. Text such as prompts and message summaries is cut to 120 characters, and messages are matched by hashes.
- Requests need a random token and pass Host/Origin checks. The page renders text only, under a Content Security Policy.
- Opening a session window runs only fixed system programs by absolute path (`cmd.exe` and `powershell.exe` on Windows, `osascript` and `open` on macOS). The only values taken from events are a session id checked as a UUID and a process number checked as an integer. The folder is passed as the working directory (on macOS as a script argument quoted with `quoted form of`), never as command text. The page sends only the session id, with a token that changes on every server start, and can trigger at most one launch per second.
- A background photo is shrunk and re-encoded in the browser and stored only in its localStorage. The original file, its name and photo metadata are not kept, and the photo is never uploaded.
- The npm package contains only `dist/`, the READMEs and `LICENSE` (checked in CI).
- Out of scope: malicious programs running as your own OS user.

## Known limitations

- States that hooks cannot report (Esc interrupts, some permission prompts, crashes) are corrected by the reconciler, so they can lag by up to a minute.
- Only sessions on this machine are shown. Cloud sessions and other machines are not.
- When upgrading from 0.1.0, run `npx desk-of-agents install` again so the collector also sends the process number and launch type. Until then, `-p` sessions are not recognized as windowless.
- Snapshots are kept for 24 hours. After a restart, sessions show as "Unknown" until they report again.

## Development

```sh
npm ci
npm test          # builds, then runs Vitest
npm run lint
npm run typecheck
```
