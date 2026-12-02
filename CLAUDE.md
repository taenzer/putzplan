# Putzplan

Cleaning-schedule web app for shared households. The product spec is in [`SPEC.md`](./SPEC.md); read it before changing behaviour.

## Conventions

- **Language:** code, identifiers, comments, commit messages, specs and docs are in **English**.
- **UI language:** German only. All UI strings live in one central place (i18n-ready); never hard-code German text in components.
- **Terminology:** use the glossary in `SPEC.md` §2 (e.g. `Round`, `Block`, `Task`, `Subtask`, `Handover`, `Complaint`), with its German UI labels.
- **Secrets** (OAuth, SMTP, `AUTH_SECRET`) only via environment variables, never committed.
