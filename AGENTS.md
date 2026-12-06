# AGENTS.md

Instructions for AI coding agents (Codex, Claude Code, others) working in this repository.
The full guide is **CLAUDE.md**. Everything in it applies here: architecture, conventions, database rules, security, testing and deployment.
Current progress and open owner decisions: **docs/STATUS.md**.

Non-negotiables:
1. Never reset, drop or rewrite the production database. Migrations are additive only.
2. Never commit secrets, `.env` files, CSV or health data.
3. RLS on every user-owned table. Server-side service access always filters by user.
4. Store kg, m, s and °C; missing data is null, not zero.
5. Run `npm run check && npm run build` before committing.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
