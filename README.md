# Putzplan

Web app for managing a shared household's cleaning schedule (working title).
Members get blocks of tasks assigned per round in rotation, check them off,
help each other out, hand tasks over with a reason and see a recap of the
previous round. Mobile-first, installable as a PWA, UI in German.

- Specification: [`SPEC.md`](./SPEC.md) (behaviour, glossary, decisions)
- Project conventions: [`CLAUDE.md`](./CLAUDE.md)

## Tech stack

| Area      | Choice                                                               |
| --------- | -------------------------------------------------------------------- |
| Framework | Next.js (App Router, server actions), React, TypeScript              |
| Styling   | Tailwind CSS                                                         |
| Auth      | Auth.js: Google, Microsoft, email magic link; sessions in the DB     |
| Database  | PostgreSQL via Drizzle ORM                                           |
| Tests     | Vitest: unit tests for the domain core, integration tests against DB |
| Hosting   | Docker Compose (app + Postgres) behind your own reverse proxy        |

Rounds advance lazily: whenever someone opens a household, due rounds are
closed and created in a locked transaction. No cron job is needed.

## Development

Requirements: Node.js 22+ and a PostgreSQL server (any recent version).

```bash
npm install
```

```bash
cp .env.example .env.local
```

Edit `.env.local`: set `DATABASE_URL` to your database and `AUTH_SECRET` to a
random value (`openssl rand -base64 33`). Then:

```bash
npm run db:migrate
```

```bash
npm run dev
```

Open http://localhost:3000. Without SMTP configured, the email sign-in link is
printed to the dev server's console instead of being sent, so you can log in
without any OAuth setup.

### Development with the Docker database

If the database runs in the Docker Compose stack (see Deployment), one command
starts it, applies pending migrations and runs the dev server on
http://localhost:3001 (port 3000 stays free for the Docker app):

```bash
scripts/dev.sh
```

It reads `POSTGRES_PASSWORD` from `.env` and publishes Postgres on
`127.0.0.1:5432` via `docker-compose.dev.yml`. Another port:
`PORT=3000 scripts/dev.sh`. A plain `docker compose up -d` would recreate the
database container without that port; to keep it published, copy the dev file
to the (gitignored) override file, which Compose loads automatically:

```bash
cp docker-compose.dev.yml docker-compose.override.yml
```

### Scripts

| Script                | Purpose                                            |
| --------------------- | -------------------------------------------------- |
| `npm run dev`         | Development server                                 |
| `scripts/dev.sh`      | Docker database + migrations + dev server (:3001)  |
| `npm run build`       | Production build (standalone output)               |
| `npm run lint`        | ESLint                                             |
| `npm run typecheck`   | TypeScript without emitting                        |
| `npm test`            | All tests (integration tests need a test DB, below) |
| `npm run db:generate` | Create a migration after changing the schema       |
| `npm run db:migrate`  | Apply migrations from `drizzle/`                   |
| `npm run db:studio`   | Drizzle Studio                                     |
| `scripts/help-screenshots/` | Screenshots for the help page ([how](scripts/help-screenshots/README.md)) |

### Tests

Unit tests always run. Integration tests run only when `TEST_DATABASE_URL`
points to a separate, disposable database; it is migrated automatically and
wiped between tests:

```bash
TEST_DATABASE_URL=postgres://putzplan:putzplan@localhost:5432/putzplan_test npm test
```

## Configuration

All configuration and secrets come from environment variables
(see [`.env.example`](./.env.example)). Never commit filled-in env files.

| Variable                                  | Required | Description                                                            |
| ----------------------------------------- | -------- | ---------------------------------------------------------------------- |
| `DATABASE_URL`                            | yes      | Postgres connection string (set automatically by Docker Compose)       |
| `AUTH_SECRET`                             | yes      | Random secret for Auth.js (`openssl rand -base64 33`)                  |
| `AUTH_URL`                                | yes      | Public base URL, e.g. `https://putzplan.example.org`                   |
| `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`    | no       | Enables Google sign-in                                                 |
| `AUTH_MICROSOFT_ENTRA_ID_ID`, `…_SECRET`  | no       | Enables Microsoft sign-in                                              |
| `AUTH_MICROSOFT_ENTRA_ID_ISSUER`          | no       | Defaults to the `common` endpoint (personal + work accounts)           |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | no | Enables email magic links via your SMTP server |
| `POSTGRES_PASSWORD`                       | compose  | Password of the bundled Postgres                                       |
| `APP_BIND`, `APP_PORT`                    | no       | Where Compose publishes the app (default `127.0.0.1:3000`)             |
| `NEXT_PUBLIC_APP_NAME`                    | no       | Display name (default "Putzplan"); applied at build time               |

At least one sign-in method must be configured in production; each provider is
enabled automatically when its variables are set.

### Sign-in providers

Accounts with the same verified email address are linked, so a person can use
Google one day and a magic link the next.

- **Google**: create an OAuth client (type "Web application") in the Google
  Cloud console. Authorized redirect URI:
  `<AUTH_URL>/api/auth/callback/google`
- **Microsoft**: register an app in Microsoft Entra ID with supported account
  types "personal and organizational". Redirect URI (platform "Web"):
  `<AUTH_URL>/api/auth/callback/microsoft-entra-id`. Create a client secret.
- **Email**: any SMTP server. Links are valid for 24 hours.

## Deployment

There are two ways to run the app with Docker. Either way, database migrations
run automatically on every container start, and the app listens on
`127.0.0.1:3000`. Point your existing reverse proxy at it and terminate TLS
there, for example with Caddy:

```
putzplan.example.org {
	reverse_proxy 127.0.0.1:3000
}
```

### Releases with automatic updates (GitHub Actions, registry, Watchtower)

This is the setup for our own Docker host. Nothing on the host has to be
reachable from the internet for deployments:

1. Publish a GitHub release with a version tag, e.g. `1.0.0` (no `v`).
2. The workflow `Deploy` ([`.github/workflows/deploy.yml`](./.github/workflows/deploy.yml))
   runs lint, type check and all tests (including the integration tests against
   a Postgres service container). Then it builds the image, starts it against a
   throwaway database (migrations, `/login`) and pushes
   `registry.der-taenzer.net/tnz/putzplan:<tag>` and `:latest`. A pre-release
   gets only its own tag.
3. [Watchtower](https://github.com/nicholas-fedor/watchtower) on the Docker
   host checks the registry every 5 minutes, pulls the new `:latest` image and
   recreates the app container. Only containers with the label
   `com.centurylinklabs.watchtower.enable: "true"` are touched, so the
   database is never auto-updated.

The deployed version is shown at the bottom of the account page ("Konto").

Renovate updates are merged automatically. Each night the workflow
`Bot-Release` creates a patch release and deploys it when only Renovate commits
are new since the last release; otherwise it opens an issue and the next
release is up to you.

One-time setup:

- **GitHub Actions:** add the repository secrets `REGISTRY_USER` and
  `REGISTRY_PASSWORD`.
- **Host, registry login:** run `docker login registry.der-taenzer.net` as
  root, so Watchtower can read `/root/.docker/config.json`.
- **Host, Watchtower:** deploy [`deploy/watchtower.compose.yml`](./deploy/watchtower.compose.yml)
  once per host (e.g. as a Portainer stack). It serves every stack on the
  host. The image itself carries the label above, so every container started
  from it is updated.
- **Host, app:** deploy [`deploy/app.compose.yml`](./deploy/app.compose.yml) as
  a stack and set its variables (Portainer: "Environment variables"; plain
  Compose: an env file passed with `--env-file`). Required are
  `POSTGRES_PASSWORD` (letters and digits only, e.g. `openssl rand -hex 24`),
  `AUTH_SECRET`, `AUTH_URL` and at least one sign-in provider.

Pinning and rollback: set `PUTZPLAN_TAG` to a release tag (e.g. `1.0.0`) and
redeploy the stack. Watchtower then stays on that tag. Migrations only go
forward, so rolling back to a release with an older schema may require
restoring a backup (see below).

### Building on the host

Without a registry, build the image directly from a checkout:

```bash
cp .env.example .env
```

Fill in `.env`: at least `POSTGRES_PASSWORD`, `AUTH_SECRET`, `AUTH_URL` (the
public HTTPS URL) and one sign-in provider. Then:

```bash
docker compose up -d --build
```

To update:

```bash
git pull && docker compose up -d --build
```

### Backups

All state lives in the Postgres volume. Back it up regularly with `pg_dump`,
for example from a daily cron job on the host:

```bash
docker compose exec -T db pg_dump -U putzplan --clean --if-exists putzplan | gzip > "backup-$(date +%F).sql.gz"
```

For a stack deployed from `deploy/app.compose.yml` (e.g. in Portainer), address
the database container by name instead, e.g.
`docker exec -i putzplan-db-1 pg_dump -U putzplan --clean --if-exists putzplan`
(the prefix is the stack name; `docker ps` shows it).

Restore into the running stack:

```bash
gunzip -c backup-YYYY-MM-DD.sql.gz | docker compose exec -T db psql -U putzplan putzplan
```

## Project structure

```
src/
  domain/          Pure scheduling logic (rounds, due-ness, rotation, fairness,
                   handovers, recap) with unit tests
  server/
    db/            Drizzle schema and connection
    services/      Use cases (households, rounds, items, handovers, …) with
                   integration tests
    queries/       Read models for the pages
  app/             Next.js routes, pages and server actions
  components/      UI components
  i18n/de.ts       All German UI strings
drizzle/           SQL migrations
deploy/            Compose files for the Docker host (app from registry, Watchtower)
scripts/migrate.mjs  Migration runner used in development and in the container
```
