# Kitchen display (/display)

Read-only kiosk view for a Nest Hub (1024x600), loaded by a DashCast-style Cast receiver.
Shows today's and upcoming events, today's chores, this week's dinners, and tonight's recipe card.
Rotates every 45 s; any tap pauses rotation for 2 min. Taps open recipe/event/chore details; chores can be marked done.
Refreshes data every 5 min. QR codes link to `https://hilltophearth.netlify.app/#recipes/<id>` (no token; the phone uses its own login).

Preview with example data: `npm run dev` then open `http://localhost:5173/display?demo=1`.
To test or screenshot the "Talk to Pip" panel directly: `http://localhost:5173/display?demo=1&pip=1`.

## Talk to Pip
A large (≥72px) button on the overview opens a full-screen "Talk to Pip" panel tailored for the Nest Hub:
- **Quick-ask buttons (≥64px)**: Instant one-tap questions ("What's for dinner?", "What's on today?", "What chores are left?", "Any reminders today?") and an "Add something to the grocery list…" button that pre-fills the draft with "Add to groceries: " ready for keyboard input.
- **On-screen QWERTY keyboard (≥56px keys)**: Big custom touch keys with uppercase/lowercase caps toggle, a `?123` layer with numbers and common punctuation (`.,?!'-:`), space, backspace, and send.
- **Read-only draft**: Rendered in a `<div>` (never an `<input>` or `<textarea>`) to prevent invoking Nest Hub/Chromium system keyboards. Strictly enforced 200-character limit with a visible counter.
- **Live thread view**: Displays recent messages to and from Pip, with assistant replies styled and auto-scrolled to the newest message. Polls every 7 seconds while the panel is open.
- **Rate limiting & safety**: Enforces 10 messages per 10-minute window per display token. If exceeded, displays a friendly "Pip needs a minute — try again soon" notice.
- **Auto-close**: Automatically closes and returns to the overview after 2 minutes with no taps.
- **Cast gesture safety**: No swipe/drag handlers anywhere to avoid triggering Nest Hub cast exits.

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
Only:
- `get_display_data` (read-only: that household's people, events, today's chores, next 7 days of meals and their recipes).
- `display_mark_chore_done` (marks one of that household's chores for today as done).
- `display_post_message` (rate-limited to 10 messages per 10 minutes per token; posts a message to Pip from 'Kitchen display' and triggers inbox webhook).
- `display_recent_pip_messages` (retrieves the last 20 messages for the household where addressee='pip').

Nothing else. No arbitrary tables, auth, or member settings. Treat the URL like a house key: revoke it if it leaks.
