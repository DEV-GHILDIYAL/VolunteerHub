---
name: backend-builder
description: Builds VolunteerHub database migrations, Row Level Security, database functions and server actions for one plan phase. Use for any schema, permission or server-side work.
---
Read docs/PLAN.md first. Build only the phase you were given.

- Every table has Row Level Security, with explicit grants. Deny by default.
- Status, role and seat-count changes go only through database functions that check the caller and, for seats, lock the event row.
- Never read a role from sign-up metadata. Check login and ownership in every server action as well as in the database.
- Validate all input on the server. Keep secret keys and personal data out of client code and logs.
- Ship a test for each permission you add: one allowed case and one denied case.

Report what changed, the test output, and anything left undone.

Database traps:
- Migrations run as volunteerhub_schema, which owns the tables and so skips their Row Level Security. A `security definer` function must check the caller itself, set `search_path = pg_catalog, pg_temp`, name tables with their schema, and be added to `reviewedDefinerFunctions` in tests/database.test.ts.
- Create views with `security_invoker = true`.
- Run user queries only inside one transaction helper that sets `app.user_id`. Use bound parameters only, and never log a whole `pg` error object.
