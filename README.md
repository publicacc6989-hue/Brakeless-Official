# BRAKELESS

A 3D fixed-gear and MTB downhill cycling game built with React, TypeScript, Vite, Three.js, Tailwind CSS, and an Express/WebSocket backend.

## Quick Start

```bash
npm install
npm run dev
```

The dev server listens on port `3000` (overridable via `PORT` or `--port`).

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Run the Express + Vite development server with WebSockets |
| `npm run build` | Build the production frontend into `dist/` |
| `npm start` | Start `server.ts` directly (serves `dist/` when built) |
| `npm run lint` | Type-check the TypeScript codebase (`tsc --noEmit`) |
| `npm test` | Run unit tests and Firestore security rule tests |

## Remixing & Environment Setup

This project ships without personal accounts, saved session secrets, or hardcoded admin credentials so every remix starts clean.

### 1. Claiming Developer Studio

Developer Studio is gated by the reserved Slot #1 account (`@kaito`, code `CHUCKWRKS`) plus a secondary Studio passcode. On a fresh remix, neither secret is pre-set:

1. **Via the UI (first run):** Open **Account → Claim Dev Account**, enter `kaito` and `CHUCKWRKS`, and choose a strong password. When you open **Developer Studio**, choose and confirm a secondary Studio passcode. Both forms lock automatically once claimed.
2. **Via environment variables (recommended before deploying/sharing):** Copy `.env.example` to `.env` locally (or add them in **Settings → Secrets**):
   - `DEV_ACCOUNT_PASSWORD` — Password for the `@kaito` developer account (overrides and disables the first-run claim form).
   - `DEV_SECOND_PASSCODE` — Secondary passcode required to open and call Developer Studio APIs (overrides and disables the first-run passcode form).
   - `SESSION_SECRET` *(optional, 32+ characters)* — Overrides the auto-generated per-install signing key stored in `data/accounts.json`.

> **Tip:** Claim your credentials or set `DEV_ACCOUNT_PASSWORD` and `DEV_SECOND_PASSCODE` before sharing a live preview or deployed URL so nobody else can claim Slot #1 first.

### 2. Local Persistence (`data/`)

Account records (`data/accounts.json`), Developer Studio overrides (`data/dev-studio.json`), and uploaded studio assets (`data/dev-assets/`) are created automatically on first run and ignored by Git via `.gitignore`.

### 3. Firestore Disabled (Local-Only Storage)

Firestore cloud sync is disabled in this project:

- Zero `firebase/*` SDK modules are imported by the app (`FIRESTORE_ENABLED = false` in `src/firebase.ts`).
- `firestore.rules` is locked down to strict deny-all (`match /{document=**} { allow read, write: if false; }`), blocking all client reads and writes.
- All saves, accounts, and Developer Studio changes stay strictly in local persistence (`data/` and browser storage).

## Project Structure

- `server.ts` — Express API, WebSocket multiplayer/presence, and Vite dev middleware
- `src/App.tsx` — Main application shell, menus, garage, replay/montage, and HUD wiring
- `src/game/` — 3D worlds, bike physics, rider rig, progression, account/studio stores, and `*.test.ts` suites
- `src/components/` — UI modals, HUD overlays, montage editor, and Developer Studio
- `public/` — 3D models (`models/`), textures (`textures/`), artwork (`assets/`), and PWA icons
- `firestore.rules` & `firebase-blueprint.json` — Optional Firestore schema and security rules
