# Help page screenshots

The help page (`/help`, `src/app/(household)/help/`) shows screenshots of a
demo household. They live in `public/help/` as `<name>-light.png` and
`<name>-dark.png`; their sizes are in `src/app/(household)/help/shots.json`.
Take them again after visible changes to the app.

Requirements: a **disposable** PostgreSQL database (the seed empties it) and
Playwright with Chromium (`npm i -g playwright && npx playwright install chromium`,
or `NODE_PATH` pointing at an existing install).

```bash
export DATABASE_URL=postgres://putzplan:putzplan@localhost:5432/putzplan_help
npm run db:migrate

# 1. Demo household: prints SESSION_TOKEN=… for the viewer "Kim"
npx vite-node --config vitest.config.ts scripts/help-screenshots/seed.ts

# 2. The app against that database (another terminal)
AUTH_SECRET=local-only AUTH_URL=http://localhost:3123 npx next dev -p 3123

# 3. Screenshots, light and dark (or only some: … shoot.mjs card plan)
SESSION_TOKEN=… BASE_URL=http://localhost:3123 node scripts/help-screenshots/shoot.mjs
```

The seed is anchored to the current date, so the running round is always two
days old. Which block the viewer gets is up to the rotation; the seed makes
sure every block has what the shots need (a fairness hint, a complaint, help
from someone else, comments). What each shot shows and how it gets there is
listed in `SHOTS` in `shoot.mjs`; the texts around them are in `de.help`
(`src/i18n/de.ts`).
