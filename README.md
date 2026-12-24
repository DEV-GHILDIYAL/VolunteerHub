<div align="center">

<img src="app/icon.svg" width="72" alt="">

# VolunteerHub

**Give your time where it counts.**

NGOs post volunteering events. People join them. The NGO records who came,<br>and every volunteer gets verified hours and a certificate that anyone can check.

[![CI](https://github.com/DEV-GHILDIYAL/VolunteerHub/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/DEV-GHILDIYAL/VolunteerHub/actions/workflows/ci.yml)
![Next.js 16](https://img.shields.io/badge/Next.js-16-17191C?logo=nextdotjs&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-17191C?logo=react&logoColor=white)
![TypeScript 6](https://img.shields.io/badge/TypeScript-6-17191C?logo=typescript&logoColor=white)
![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL-18-17191C?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-ready-FF4B32?logo=docker&logoColor=white)

[What it does](#what-it-does) · [How it works](#how-it-works) · [Run it](#run-it) · [Security](#security) · [Status](#status)

<img src="docs/readme/home.jpg" alt="The home page: Give your time where it counts." width="100%">

</div>

## What it does

| For volunteers | For NGOs | For admins |
|---|---|---|
| Find events by city, state, cause and date | Register, and upload the papers that prove it | Check every NGO before it can post |
| Join at once, or through a waiting list | Post events with a picture, in person or online | Check the events and pictures of new NGOs |
| Get reminders, a calendar file and a share link | Record attendance on a phone, even with bad internet | Answer reports, with the urgent ones on top |
| Collect verified hours, badges and certificates | Show a logo, a cover and past events on its own page | Pause parts of the site on a bad day |

<table>
  <tr>
    <td width="50%"><img src="docs/readme/event.jpg" alt="The page of an event"></td>
    <td width="50%"><img src="docs/readme/ngo.jpg" alt="The page of an NGO"></td>
  </tr>
  <tr>
    <td align="center">An event</td>
    <td align="center">An NGO</td>
  </tr>
</table>

<img src="docs/readme/phone.jpg" alt="Four pages on a phone" width="100%">

<sub>The NGOs, events and pictures in these screenshots are samples.</sub>

## How it works

```mermaid
flowchart LR
  A[NGO registers] --> B{Admin checks<br>the papers}
  B -->|approved| C[NGO posts an event]
  C --> D[Volunteers join]
  D --> E[NGO records<br>who came]
  E --> F[Verified hours<br>and certificate]
  F --> G[Anyone checks it<br>by code or QR]
```

Under the hood:

```mermaid
flowchart LR
  U[Browser] --> N[Next.js app]
  N -->|own role, Row Level Security| P[(PostgreSQL)]
  N -->|separate login role| P
  P -->|mail queue| M[Mail sender] --> S[SMTP]
```

## Run it

You need Docker and Node 24.

```sh
npm ci
node scripts/setup-env.mjs                    # creates .env, or adds what is missing
docker compose up -d --build --wait db app
```

| What | Where |
|---|---|
| The site | http://localhost:3000 |
| Its emails (none is really sent) | http://localhost:8025 |

`docker compose down` stops it and keeps the data.

<details>
<summary><b>Edit with live reload</b></summary>

Stop the app container and run the dev server against the same database:

```sh
docker compose stop app
npm run dev
```

</details>

<details>
<summary><b>Run the tests</b></summary>

The site must be running for the last two.

```sh
npm run lint
npm run typecheck
node --env-file=.env node_modules/vitest/vitest.mjs run
npx playwright install chromium               # first time only
npm run test:e2e
```

</details>

<details>
<summary><b>Make someone an admin</b></summary>

They sign up, confirm their email and turn on two-factor login on their account page. Then:

```sh
node --env-file=.env scripts/admin.mjs add person@example.org
```

Use `remove` to take it away. Turning two-factor off takes it away too. The website itself has no way to add an admin.

</details>

<details>
<summary><b>Change the database</b></summary>

Add a new numbered file in `db/migrations`. Never edit one that has already been applied: the migration script refuses changed files.
Every new table needs Row Level Security and explicit grants for `volunteerhub_app`.

</details>

## Security

- **The database guards the data itself.** Row Level Security decides who sees each row, and changes go through functions that check who is asking.
- **Admins need two-factor login,** and nobody can become one through the website.
- **Phone numbers stay private.** An NGO sees them only for confirmed volunteers, and only until a week after an in-person event.
- **Pictures are made anew,** so the place where a photo was taken is gone. Those of new NGOs wait for an admin.
- **Hours cannot be edited quietly.** Each correction is a new entry, and a certificate that is no longer true stops being valid.
- **A strict content policy:** no outside scripts, fonts or images.

## Where things are

| Folder | What is in it |
|---|---|
| `app` | Pages, forms and API routes |
| `components` | Parts that pages share |
| `lib` | Rules, database access, emails, pictures |
| `db/migrations` | The database, step by step |
| `tests`, `e2e` | Database and unit tests, browser tests |
| `docs` | [The full plan](docs/PLAN.md) and [the current state](docs/HANDOFF.md) (in Hinglish) |

## Status

In development. It is not online yet.

- [x] Accounts, NGO checks, events
- [x] Joining, waiting lists, emails and reminders
- [x] Attendance, verified hours, certificates
- [x] Reports, account deletion, privacy tools
- [x] Logos, covers and event pictures
- [x] Photos after an event, and a way for anyone to have one removed
- [x] Questions from the NGO, skills, name and password changes
- [ ] Hosting on AWS, backups, real email
- [ ] A pilot with real NGOs
- [ ] Public launch
