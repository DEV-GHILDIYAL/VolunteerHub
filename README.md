# VolunteerHub

NGOs post events, volunteers join, and attendance is verified. The full plan is in [docs/PLAN.md](docs/PLAN.md).

## Run it

Needs Docker and Node 24.

```sh
npm ci
node scripts/setup-env.mjs                    # creates .env, or adds what is missing
docker compose up -d --build --wait db app    # http://localhost:3000
```

`docker compose down` stops it and keeps the data.

On your computer no email is really sent. Read the site's emails at http://localhost:8025.

To edit with live reload, stop the app container and run the dev server against the same database:

```sh
docker compose stop app
npm run dev
```

## Check it

The site must be running for the last two.

```sh
npm run lint
npm run typecheck
node --env-file=.env node_modules/vitest/vitest.mjs run
npx playwright install chromium               # first time only
npm run test:e2e
```

## Make someone an admin

They sign up, confirm their email and turn on two-factor login on their account page. Then:

```sh
node --env-file=.env scripts/admin.mjs add person@example.org
```

Use `remove` to take it away. Turning two-factor off takes it away too. The website itself has no way to add an admin.

## Database changes

Add a new numbered file in `db/migrations`. Never edit one that has already been applied: the migration script refuses changed files.
Every new table needs Row Level Security and explicit grants for `volunteerhub_app`.
