# Kitchen display (/display)

Read-only kiosk view for a Nest Hub (1024x600), loaded by a DashCast-style Cast receiver.
Shows today's and upcoming events, today's chores, this week's dinners, and tonight's recipe card.
Rotates every 45 s; any tap pauses rotation for 2 min. Taps open recipe/event/chore details; chores can be marked done.
Refreshes data every 5 min. QR codes link to `https://hilltophearth.netlify.app/#recipes/<id>` (no token; the phone uses its own login).

Preview with example data: `npm run dev` then open `http://localhost:5173/display?demo=1`.

## Make a token
Migration `011_display_tokens.sql` must be applied. Signed in to Hearth as a household member, run (browser console or a bot signed in as a member):
```js
const { data } = await supabase.rpc('create_display_token', { p_household: '<HOUSEHOLD_ID>', p_label: 'Kitchen Nest Hub' })
// data.token is shown ONCE. Only its sha256 hash is stored.
```
Display URL: `https://hilltophearth.netlify.app/display?t=<TOKEN>`

## Revoke
```js
await supabase.rpc('list_display_tokens', { p_household: '<HOUSEHOLD_ID>' })
await supabase.rpc('revoke_display_token', { p_id: '<TOKEN_ID>' })
```
A revoked token immediately returns nothing.

## What the token can do
Only `get_display_data` (read-only: that household's people, events, today's chores, next 7 days of meals and their recipes) and `display_mark_chore_done` (marks one of that household's chores for today as done). Nothing else. No inbox, groceries, or settings. Treat the URL like a house key: revoke it if it leaks.
