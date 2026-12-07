# Coding assistant rules

These rules apply to every AI coding assistant working in this repo (Antigravity/Gemini, Cursor, Claude, etc.).

1. **Ask instead of assuming.** If requirements are unclear or ambiguous, ask before writing code.
2. **Keep changes minimal.** Make the smallest change that solves the problem. Don't turn 50 lines into 300.
3. **Don't touch code that wasn't asked about.** No drive-by refactors, renames, reformatting, or "improvements" outside the request.
4. **Verify before saying done.** Run the build, tests, or the app and confirm it works before reporting the task complete.
5. **Ship verified Hearth updates directly.** Once tests, lint, build, and mobile visual QA pass (`360px`/`390px` with real names like `"Hilltop Hearth"`), bump `updates/version.json` first, pack & publish Android OTA (`node scripts/pack-ota.js`), verify live manifest + SHA-256 + baked version, and push to `origin/main` without extra push-confirmation prompts. (Still ask before changing prod SQL or spending on paid APIs.)
6. **Prevent CSS mojibake & low-effort skins.** Always use ASCII CSS escapes (`\2022`, `\2713`, `\203A`) for CSS `content:`. Custom Hearth themes must use bespoke artwork (no cartoon SVGs) and distinct layouts/flows.
