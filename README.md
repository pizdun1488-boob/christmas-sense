# ChristmasSense website

Static frontend for **ChristmasSense**: landing page, invite-only registration, subscription keys, loader download, forum and owner admin panel. Hosted on GitHub Pages; auth and database run on Supabase.

## Frontend

- Plain HTML/CSS/ES modules, no build step, relative links work under `/<repo>/`.
- `js/config.js` holds the public Supabase URL and the public `anon` key; every table is protected by Row Level Security on the server.
- `downloads/ChristmasSense.exe` is the public loader build; `downloads/version.json` is the update manifest checked by the loader.

## Features

- Invite-only registration, accounts, subscription keys and owner admin panel.
- Forum with threads, replies, attachments and staff moderation.
- Loader sign-in inside the desktop loader; access is enforced server-side.

## Deploying to GitHub Pages

Publish the repository root on the `main` branch. `.nojekyll` is present so static assets are served as-is.

## Local preview

```powershell
npx serve .
```

Do not open via `file://`; ES modules and Supabase auth need HTTP(S).
