# Taskgram

A Things 3-style task app for [Postgram](https://github.com/ivo-toby/postgram) — fast, keyboard-friendly
on the desktop, installable on your phone, and usable offline. Postgram stays the source of truth:
Taskgram only reads and writes tasks through the Postgram API.

> Taskgram is an independent project. It works with Postgram but is not affiliated with or endorsed
> by the Postgram project.

## Features

- **Things-style lists** — Inbox, Today (with This Evening), Upcoming, Anytime, Someday, Waiting and
  Logbook; areas and projects; drag & drop; quick entry and quick find; keyboard shortcuts on desktop,
  swipe gestures on mobile.
- **Tasks with detail** — notes, checklists, tags, start date, deadline, reminders, and links to other
  Postgram knowledge (search and link memories, people, documents).
- **Vikunja-style power features** — priorities (low … do now), progress percentage, pinning, a kanban
  board per project, saved filters (labels, priority, project, area, deadline, sorting), task relations
  (blocked by, subtask of, depends on, duplicate of, related), duplicating tasks and Quick Add Magic:
  type `Call supplier +renovation *phone !4 tomorrow` to set project, label, priority and date at once
  (dates are only picked up at the end of the title, e.g. `… tomorrow` or `… due friday`).
- **Radar per area** (modules *Werkradar* and *Privéradar*, on by default) — a project board for Work and Personal: every Postgram project with the radar tag (default `werkradar`
  / `priveradar`) becomes a card with status (red/amber/green), phase, next step, external party,
  deadline and risk, plus a bar of its open tasks per status. Edit those fields inline; they are stored
  in the project's metadata, so other tools reading Postgram see the same picture.
- **Optional modules** — extra views you switch on, off and configure in Settings (stored on the server, so
  every device agrees): the **Leesdossier** reading list and the **Radar** project boards. Add your own as a
  folder under `modules/`; see [docs/modules](docs/modules/README.md).
- **Recurring tasks** — daily, weekly on chosen days, monthly (a day, the last day, or e.g. the first Monday), yearly, or N days/weeks
  after completion, with an optional end date. Quick Add understands `every monday`, `elke 2 weken`, `elke eerste maandag`.
  Completing one creates exactly one next occurrence; undo removes it again.
- **Copy a project** — reuse a finished or running project as a template: same tasks, fresh progress, all dates shifted to
  a new start date.
- **Events in Upcoming** — with a personal calendar feed (`CALENDAR_FEEDS`), the next seven days show your events above
  the tasks. Read-only.
- **Focus timer** — start a visual countdown from any task (timer button, or `Shift+F`). It starts at the
  Dagplanning estimate (else 25 minutes), shows one checklist step at a time, keeps the screen awake, survives a
  reload and folds into a small pill. With push on, the device that started it gets a notification when time is
  up, even when the phone is locked.
- **Break a task into small steps** — with a Mistral key, ✨ in the task editor suggests 3–7 tiny, concrete steps
  (only the title is sent); pick the ones you want and they become the checklist. The focus timer then shows them one
  at a time.
- **Visual day timeline** (Dagplanning module) — once you lock in the day's plan, your tasks and calendar events
  appear as blocks on a timeline from *now*, with free gaps, a focus button per block and what no longer fits listed
  calmly underneath.
- **Offline first** — the app and your tasks are cached on the device. Changes made offline are queued
  and synced automatically; real conflicts are shown instead of silently overwritten.
- **Push notifications** — a morning digest with today's top three tasks, an optional evening digest
  (what you finished today and what is lined up tomorrow, the week ahead on Sundays), and per-task
  reminders (Web Push; on iOS after adding the app to the home screen).
- **Login your way** — built-in password login, a trusted reverse proxy (Authelia, Authentik,
  oauth2-proxy, Cosmos Cloud, …) or OpenID Connect.
- **Share to Taskgram** — on Android the installed app appears in the share menu and opens Quick Entry with the shared
  text or link. iOS has no share target for web apps: make a Shortcut that opens `https://<your-host>/?text=<shared text>`.
- **Search completed tasks** — Quick Find also looks through the logbook on the server, and can reopen what it finds.
- **Dutch and English** interface.

## How it works

```
browser (PWA) ──▶ Taskgram server (Node) ──▶ Postgram API
                  • holds the Postgram API key
                  • authentication, CSRF protection
                  • push notification scheduler
```

The browser never sees your Postgram API key. The server exposes a small, validated API that only
allows task operations (plus read-only knowledge search for linking).

### Mapping to Postgram

| In the app | In Postgram |
| --- | --- |
| Inbox | `status: inbox` |
| Today / This Evening | `metadata.start_date` ≤ today (`metadata.evening`), or deadline reached |
| Upcoming | `metadata.start_date` in the future (`status: scheduled`) |
| Anytime | `status: next` / `active` without a future start date |
| Someday | `status: someday` |
| Waiting | `status: waiting` |
| Logbook | `status: done` (`metadata.completed_at`) |
| Deadline | `metadata.due_date` |
| Checklist | `metadata.checklist` |
| Repeat | `metadata.recurrence`; chain via `recurrence_parent_id` / `recurrence_next_id`. Completed outside Taskgram (agent, CLI)? The server adds the next one within ~7 minutes |
| Reminder | `metadata.reminder_time` (HH:MM, on the start date or deadline) |
| Project | a Postgram `project` entity; the task gets `metadata.project_id` and a `part_of` edge |
| Area | `visibility` (`work`, `personal`, `shared`) |
| Waiting since / last reviewed | `metadata.waiting_since`, `metadata.reviewed_at` (`YYYY-MM-DD`) |
| Radar card | a `project` tagged `werkradar` / `priveradar`; fields in `metadata` (`code`, `naam`, `fase`, `rag`, `volgende_stap`, `extern`, `deadline`, `risico`, `sort`) |
| Notes | everything after the first line of `content` |
| Priority | `metadata.priority` (1 low … 5 do now) |
| Progress | `metadata.percent_done` (0–100) |
| Pinned | `metadata.favorite` |
| Task relations | Postgram edges between tasks (`blocked_by`, `part_of`, `depends_on`, `duplicates`, `related_to`) |
| Board column | derived from `status` (inbox, next/active/scheduled, waiting, someday, done) |
| Saved filters | `filters.json` in `DATA_DIR` on the Taskgram server, cached in the browser for offline use |
| Module on/off | `modules.json` in `DATA_DIR` on the Taskgram server |
| Leesdossier book | a `document` tagged `book`; fields in `metadata` (`title`, `author`, `status` = `te-lezen`/`lezend`/`uit`/`gestaakt`, `cat`, `rating` 0–5, `progress` 0–100, `order` (0 = not queued), `note`, `src`, `verify`, `started`, `done_at`, `updated`, `vault_path`); `content` is "title — author" plus the note |
| Referentie item | a `document` tagged `vastpinnen` (configurable); title from `metadata.title` or the first line of `content`, order from `metadata.order`; read-only |
| Context | `metadata.context` plus linked Postgram entities (edges) |

## Getting started

You need a Postgram instance and an API key for it. Then:

```bash
cp .env.example .env      # fill in POSTGRAM_URL, POSTGRAM_API_KEY and a login method
docker compose up -d      # see docs/deployment.md
```

Put it behind HTTPS (offline mode, installation and push require a secure origin).
**[docs/deployment.md](docs/deployment.md)** covers every login mode, push notifications, reverse proxy
examples and updating.

## Development

Requires Node.js 22+.

```bash
npm install
cp .env.example .env      # set POSTGRAM_URL, POSTGRAM_API_KEY and AUTH_MODE=dev
npm run dev               # web app on http://localhost:5187, API on :3017
npm test                  # unit tests (Vitest)
npm run test:e2e          # end-to-end tests against a mock Postgram (needs Google Chrome)
npm run typecheck
npm run build
npm run hash-password     # create AUTH_PASSWORD_HASH for password mode
```

`AUTH_MODE=dev` disables authentication and refuses to start with `NODE_ENV=production`.

Project layout: `src/` React client (Vite, Tailwind, TanStack Query, service worker in `src/sw.ts`),
`server/` Hono server, `shared/` code used by both (dates, recurrence, list rules), `tests/` e2e suite
with a mock Postgram.

## Modules

Optional views on top of the task lists, each switched on or off (and configured) under **Settings → Modules**.
A disabled module has no route, no menu item, and its API refuses requests. On/off and settings are stored on the
server; secrets only come from environment variables.

| Module | What it does | Docs |
| --- | --- | --- |
| **Dagplanning** | Morning and evening ritual with a capacity check per area that learns from what you actually finish; AI or rule-based estimates, agent tasks count only your attention | [docs/modules/dagplanning.md](docs/modules/dagplanning.md) |
| **Weekreview** | Weekly check of stalled projects, long-waiting tasks and an old inbox, with one decision per item | [docs/modules/weekreview.md](docs/modules/weekreview.md) |
| **Leesdossier** | Reading list in Postgram with queue, backlog, quarterly goal, Markdown export and optional KOReader sync | [docs/modules/leesdossier.md](docs/modules/leesdossier.md) |
| **Werkradar / Privéradar** | Project board per area from tagged Postgram projects | [docs/modules/radar.md](docs/modules/radar.md) |
| **Cockpit** | Features per stage with their workspaces, unpushed/dirty/missing risks and resumable agent sessions (needs Postgram workspace tracking) | [docs/modules/cockpit.md](docs/modules/cockpit.md) |

A module is one folder `modules/<id>/` (manifest, view, optional server); there is no central list, so you can add
your own — or keep private ones in a separate repository and build an overlay image.
See **[docs/modules/README.md](docs/modules/README.md)**.

## License

[MIT](LICENSE). Postgram is a separate project with its own license and trademark policy.
