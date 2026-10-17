# Hearth

Hearth is a small family hub: chores, dinners, the week, and a shared inbox. A cottage scene celebrates finished chores. Phones share one household through Supabase. Until that database is ready, the same screens keep the week on this phone.

Gage, Alexa, and Lilah start on the list. A phone that has not joined a household can keep a starter week locally. A signed-in household shows only what Supabase returns.

## Run it

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:4731](http://127.0.0.1:4731). The dev server listens on port **4731**.

`npm run build` typechecks and writes `dist/`. `npm run preview` serves that build on the same port.

The public Supabase URL and publishable key are the defaults, also listed in `.env.example`. Copy that file to `.env` only if you want to point at a different project. Set `VITE_HEARTH_LOCAL=1` to skip the network and use this phone only.

If the schema is not applied yet, or anonymous sign-in is off, and this phone has not signed in, Hearth says so and keeps a starter week in `localStorage` (`hearth.v1`). That starter is chores and a few weekly plans. It does not include sample dinners, a cabin trip, or an unscheduled work banner. Joining or creating a household deletes `hearth.v1`. After that, the screens show only Supabase rows. If those rows fail to load, Hearth waits and offers **Check again** instead of filling in the starter. Optional columns added in migration 002 are read when they exist. A Postgres `42703` (column does not exist) falls back to the original event and meal columns, so the week still loads before that file is applied. The “turned off” banner is shown only when Supabase auth settings report `anonymous_users: false`, or when sign-in fails with `anonymous_provider_disabled` and that setting is not on. Any other failure stays a connection message. Hearth rechecks that setting on its own, and **Check again** on the banner runs the check immediately. The inbox, reminders, meals, and calendar all work in the on-phone mode. House Pip does not reply until Supabase is connected.

Android Chrome can install Hearth. The production build includes a web manifest, a service worker that caches the app shell, and an **Install app** button when the browser offers the prompt.

## Home screen

Long-press the installed Hearth icon. Android Chrome shows the manifest shortcuts **Today**, **Add reminder**, and **Inbox**. Those open the real screens. Add reminder opens the inbox with the reminder form ready. This is the home-screen action an installed site can actually offer.

A live home-screen widget is not available. Chrome on Android does not implement the manifest `widgets` member or `self.widgets`. That API is Edge on Windows 11, and it fills the Windows Widgets Board with Adaptive Cards, not an Android home-screen tile. Chrome drops the member, so adding it to this manifest would not show dinners or chores on the launcher.

A true widget needs a native Android `AppWidgetProvider` (or Jetpack Glance) inside an app package. Two wrappers can host one:

- **Trusted Web Activity** (Bubblewrap or PWABuilder). The site stays the UI inside Chrome. The widget is a separate native layout that would call a small read-only endpoint on an update interval. The domain needs `/.well-known/assetlinks.json`, a signing key, and a Play listing or a sideloaded build. A Netlify deploy updates the site, not the widget layout.
- **Capacitor.** Same native widget, plus a WebView shell you build and ship yourself.

Neither wrapper is in this repo. The installed PWA from Chrome is the app the family uses.

## Supabase

Do this in the project at `https://esptevwgjgfvwdxwesgs.supabase.co`. The app does not create or change that project by itself.

1. Open the SQL editor and run the whole file [`supabase/schema.sql`](supabase/schema.sql). It is idempotent: tables, policies, seed function, and realtime publication. Running it again replaces functions and policies without duplicating a household.
2. Run [`supabase/migrations/002_events_meals_recipes.sql`](supabase/migrations/002_events_meals_recipes.sql) in the same editor. It only adds columns, a reusable `recipes` table, and a private `recipe-photos` storage bucket. Existing rows stay. Hearth still opens the week if this file has not been applied yet. Dinner times, skipped dates, all-day ranges, and recipe cards save once it has been applied.
3. Run [`supabase/migrations/003_push_and_calendar.sql`](supabase/migrations/003_push_and_calendar.sql) when you want notifications and the calendar feed. It adds preference columns, push subscriptions, private calendar tokens, and a delivery log. Existing rows stay. The week still loads if this file has not been applied yet.
4. Run [`supabase/migrations/004_recipe_card_style.sql`](supabase/migrations/004_recipe_card_style.sql) when you want the Chef Pip subtitle, emoji, portion chip, protein chip, and footer to save. The card still draws from the original recipe columns if this file has not been applied yet.
5. Run [`supabase/migrations/005_recipe_book.sql`](supabase/migrations/005_recipe_book.sql) when you want a favorite heart and an explicit dinner-or-treat label to save for the whole family. The Recipes screen still lists every card, and a title such as pops or treat is shown as a treat, if this file has not been applied yet.
6. In **Authentication → Sign In / Providers**, turn on **Anonymous sign-ins**. Each phone gets an anonymous user. Membership, not a shared password stored in the database in plain text, decides what they can read.
7. Open Hearth, choose **Create**, name the household, and pick a passcode of at least 8 characters (a phrase, not a short pin). Creating a household inserts Gage, Alexa, Lilah, the starter chores for Sat Oct 17–Sat Oct 24 2026, and the weekly plans.
8. On the other phones, choose **Join** and enter the same passcode.

The passcode is bcrypt-hashed. The browser only has the publishable key (`VITE_SUPABASE_ANON_KEY`). Authenticated family members can change their own household. They cannot insert House Pip messages or morning notes. They can dismiss notes, post as themselves, and create or complete reminders.

Optional reset from the SQL editor, signed in as the database owner. This replaces chores and calendar events for people named Gage, Alexa, and Lilah. It does not wipe meals, groceries, messages, notes, or reminders.

```sql
select public.reseed_starter('PASTE-HOUSEHOLD-UUID');
```

Family weeks run Saturday through the next Saturday so the catch-up Saturday stays on the same screen.

## Deploy on Netlify

`netlify.toml` sets the build command, the publish directory, the Node version, and the SPA redirect (`/*` → `/index.html` with status 200). Netlify serves real files first, so JS and CSS are not rewritten.

1. Push this project to a Git host and import it in Netlify as a new site.
2. Netlify reads `netlify.toml`:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Node 22
3. You do not have to set environment variables. The public Supabase URL and publishable key are built in. To override them, add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in **Site configuration → Environment variables**, then redeploy. Never add a service role key under a `VITE_` name. Anything with that prefix is shipped to the browser.
4. Deploy. Deep links such as `/#inbox` reload correctly because of the redirect.

## What the family sees

- **Today** — morning notes, reminders that are due or overdue, today’s chores, dinner (with its time and recipe card), and plans. Skip one occurrence of a repeating or multi-day plan from the day it lands on.
- **Chores** — the Saturday-to-Saturday week. Each visit can be to do, doing, or done, and can be assigned. Marking done pops the cottage. Repeating chores are editable. An empty week can be laid out from those repeats; the trailing Saturday stays open for catch-up.
- **Meals** — a dinner for the day, with a time, notes, who’s cooking, an optional link, and a Chef Pip recipe card. The card uses the dashed cream layout: Fredoka title, subtitle, timing chips, a two-column ingredient list, numbered steps, a yellow pull-out step, and the Chef Pip footer. Wrap a note in `*asterisks*` for italics. Start a step with `PULL|` for Dad’s portion or `TIP|` for a fun tip. The original card image can be attached under the rendered card. The grocery list can take a recipe’s ingredients.
- **Recipes** — the household recipe book. Every card shows up, including ones that are not attached to a dinner. Tiles show the emoji, title, subtitle, and time chips. Search, and filter by dinner, treat, protein, or favorite. Open a tile for the full Chef Pip card. Add, edit, or delete a recipe there, and plan it onto a night.
- **Week** — school, gymnastics, bedtime, disc golf, and Putt Night. A fresh household leaves Alexa’s work at about 6:00am–8:00pm with the days unset, and the week says so. A single-date Work plan for the same person takes that banner down. Pick days to repeat weekly, or “Just this date” for one day or an all-day date range. A repeating plan can end on a date, and Skip this day leaves the other days alone. Dinner time shows on the selected day. **Add to my calendar** opens the private calendar link.
- **Inbox** — messages and reminders. A message has an author, text, time, and status `new`, `seen`, or `handled`. House Pip replies show up as their own bubbles. A reminder has text, a due date and time, an optional person, and an optional daily or weekly repeat.
- **Us** — rename people, colors, and avatars. The same people are used everywhere. **Notifications and calendar** opens the screen for this phone’s alerts and a private calendar link.

Starter chores: Clean Bedrooms (weekly, 45 min), Clean Bathrooms (weekly, 45 min), Clean Kitchen & Living Room (weekly, 60 min), Cat Litter (3× a week, 10 min), Laundry (4× a week, 30 min). Litter and laundry durations are estimates and can be edited. Assignees start unset.

Saturday Oct 17: laundry and litter. Sunday: bathrooms. Monday: laundry, litter, bedrooms. Tuesday: kitchen and living room. Wednesday: laundry. Thursday: litter. Friday: laundry. Saturday Oct 24: open.

## Notifications and the calendar feed

Both features wait on [`supabase/migrations/003_push_and_calendar.sql`](supabase/migrations/003_push_and_calendar.sql). Until that file is applied, the rest of Hearth keeps working and saving those settings shows the migration path.

### Web push

Each phone opts in from **Notifications and calendar**, picks who the phone belongs to, and can turn off reminders, morning notes, House Pip replies, or newly assigned chores for that person. Subscriptions live in `push_subscriptions`. A Netlify scheduled function, `netlify/functions/notify.mjs`, runs every 10 minutes, finds what became due in the last 36 hours, and sends one notification per person per item. Repeating reminders are keyed by their due time, so the next occurrence can ping again. Chores only ping when `assignee_set_at` changes, so chores that were already assigned are left alone.

Generate a key pair on your own machine. Do not commit the private key.

```bash
npx web-push generate-vapid-keys
```

Set these in Netlify (**Site configuration → Environment variables**). The first one is public and is baked into the browser build, so change it and redeploy. The others stay on the server. Never create a `VITE_` variable for the private key or the service role.

| Name | Where |
| --- | --- |
| `VITE_VAPID_PUBLIC_KEY` | Public. Same value as the next row. |
| `VAPID_PUBLIC_KEY` | Server. The public key. |
| `VAPID_PRIVATE_KEY` | Server. Secret. |
| `VAPID_SUBJECT` | Server. A `mailto:` address for the push service. |
| `SUPABASE_URL` | Server. `https://esptevwgjgfvwdxwesgs.supabase.co` |
| `SUPABASE_SERVICE_ROLE_KEY` | Server. Secret. Used only by the functions. |

The dev server does not register the service worker, so turn notifications on from the installed app or a production deploy. If the keys are missing, the schedule still returns a short explanation instead of sending.

### Calendar feed

**Add to my calendar** creates an unguessable token in `calendar_feeds`. Copy the link into Google Calendar (**Other calendars → From URL**) or Samsung Calendar (**Settings → Add calendar → Subscribe to calendar**). The address is `https://your-site/.netlify/functions/calendar?token=...` and it is served by `netlify/functions/calendar.mjs` with the service role. A household link includes every plan. A person’s link includes their events, events for everyone, chores assigned to them, and dinners they cook. Plans, chores, and dinners can each be left off. Revoke replaces the trust in that link; make a new one afterward.

Weekly plans become `RRULE` entries. Skipped days are `EXDATE`s, or, for a multi-day all-day plan, the skipped day is left out. Times are floating local times, which matches a family in one timezone. The feed is one-way.

## House Pip

House Pip is an external assistant. This app has no built-in model. Pip uses the **service role key on a server** and the Supabase REST API. The service role bypasses row level security, so it must never be placed in the repo, in Vite, or in a Netlify variable that starts with `VITE_`.

```bash
export SUPABASE_URL="https://esptevwgjgfvwdxwesgs.supabase.co"
export SERVICE_ROLE_KEY="paste-the-service-role-key-here"
export HOUSEHOLD_ID="the-household-uuid"
```

Send these headers on every call:

```bash
-H "apikey: $SERVICE_ROLE_KEY" \
-H "Authorization: Bearer $SERVICE_ROLE_KEY" \
-H "Content-Type: application/json" \
-H "Prefer: return=representation"
```

Do not select `passcode_hash`. Ask for `id, name` when you list households.

```bash
curl "$SUPABASE_URL/rest/v1/households?select=id,name" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY"
```

People, for ids when assigning work:

```bash
curl "$SUPABASE_URL/rest/v1/people?household_id=eq.$HOUSEHOLD_ID&select=id,name" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY"
```

### Read new messages, reply, and mark them handled

A sensible order: read new person messages, mark them `seen`, do the work, post a reply, then mark the original `handled`.

```bash
# 1. New notes from the family
curl "$SUPABASE_URL/rest/v1/messages?household_id=eq.$HOUSEHOLD_ID&author_kind=eq.person&status=eq.new&order=created_at.asc" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY"

# 2. Mark one seen
curl -X PATCH "$SUPABASE_URL/rest/v1/messages?id=eq.MESSAGE_UUID" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"status":"seen"}'

# 3. Reply as House Pip. The family sees this bubble.
curl -X POST "$SUPABASE_URL/rest/v1/messages" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "author_kind": "assistant",
    "person_id": null,
    "author_label": "House Pip",
    "body": "Saturday is laundry and litter. Bedtime is still 7:30.",
    "status": "new"
  }'

# 4. Mark the original note handled
curl -X PATCH "$SUPABASE_URL/rest/v1/messages?id=eq.MESSAGE_UUID" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"status":"handled"}'
```

`status` is `new`, `seen`, or `handled`. `author_kind` is `person` or `assistant`. The app marks Pip replies `seen` when someone opens the inbox.

### Morning notes and conflict alerts

The app does not invent conflicts. Pip writes `assistant_notes`, and Today shows notes dated today plus undismissed conflicts from the last three days. The family can set `dismissed` to true and cannot insert notes with the publishable key.

Thursday is a ready example: Lilah has gymnastics 6:00–8:00pm and bedtime at 7:30pm.

```bash
curl -X POST "$SUPABASE_URL/rest/v1/assistant_notes" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "note_type": "debrief",
    "title": "Saturday",
    "body": "Laundry and cat litter are on the list. Lilah'\''s bedtime is 7:30.",
    "note_date": "2026-10-17",
    "dismissed": false
  }'
```

`note_type` is `debrief`, `conflict`, or `info`. Edit with `PATCH /rest/v1/assistant_notes?id=eq.NOTE_UUID`.

### Reminders

Reminders live in `public.reminders` and show on the inbox board. Today lists ones that are not done and whose due date is today or earlier. Columns:

| Column | Meaning |
| --- | --- |
| `body` | The reminder text (1–500 characters) |
| `due_at` | Timestamp, for example `2026-10-22T23:00:00Z` |
| `person_id` | Optional person uuid, or `null` |
| `repeat` | `none`, `daily`, or `weekly` |
| `done` | `false` until someone completes it |
| `completed_at` | Set when it is completed |

```bash
# Create
curl -X POST "$SUPABASE_URL/rest/v1/reminders" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "body": "Pack the gym bag",
    "due_at": "2026-10-22T23:00:00Z",
    "person_id": "LILAH_UUID",
    "repeat": "weekly",
    "done": false
  }'

# Read open reminders, soonest first
curl "$SUPABASE_URL/rest/v1/reminders?household_id=eq.$HOUSEHOLD_ID&done=eq.false&order=due_at.asc" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY"

# Complete. Send only done=true.
curl -X PATCH "$SUPABASE_URL/rest/v1/reminders?id=eq.REMINDER_UUID" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"done": true}'
```

A one-time reminder stays `done: true`. A daily or weekly reminder is rolled forward by the database: `due_at` moves 1 day or 7 days (skipping slots already in the past), `done` returns to `false`, and `completed_at` is the last completion. Read the `Prefer: return=representation` body so you store the new due time. Edit text or schedule with PATCH on `body`, `due_at`, `person_id`, or `repeat`. Delete with `DELETE /rest/v1/reminders?id=eq.REMINDER_UUID`.

The phone does the same roll-forward when someone taps Done, including in the on-phone copy.

### Chores, meals, and events

Chore status is `todo`, `in_progress`, or `done`. Event `days_of_week` uses `0` for Sunday through `6` for Saturday. An empty `days_of_week` and a null `event_date` means the plan is not on the calendar yet (Alexa’s work). A one-off has `event_date` set and an empty `days_of_week`. After the migration, `all_day` clears the times, `end_date` is the inclusive last day of a one-off range or the last day a weekly plan still occurs, and `exception_dates` lists days to skip. Meals can set `dinner_time` and `recipe_id`. Recipe photos go in the private `recipe-photos` bucket at `{household_id}/{recipe_id}/{file}`.

```bash
# Edit a chore template
curl -X PATCH "$SUPABASE_URL/rest/v1/chores?id=eq.CHORE_UUID" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"name":"Clean Bedrooms","times_per_week":1,"duration_minutes":45}'

# Add a visit. assignee_id may be null.
curl -X POST "$SUPABASE_URL/rest/v1/chore_instances" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "chore_id": "CHORE_UUID",
    "scheduled_date": "2026-10-24",
    "assignee_id": null,
    "status": "todo"
  }'

# Assign Alexa and mark it done
curl -X PATCH "$SUPABASE_URL/rest/v1/chore_instances?id=eq.INSTANCE_UUID" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"assignee_id":"ALEXA_UUID","status":"done"}'

# Dinner
curl -X POST "$SUPABASE_URL/rest/v1/meals" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "meal_date": "2026-10-17",
    "title": "Tacos",
    "notes": "Lilah likes them mild",
    "recipe_url": "",
    "cook_id": "ALEXA_UUID",
    "dinner_time": "18:00",
    "recipe_id": null
  }'

# One-off event
curl -X POST "$SUPABASE_URL/rest/v1/events" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "title": "Dentist",
    "person_id": "LILAH_UUID",
    "start_time": "15:45",
    "end_time": "16:30",
    "leave_time": "15:20",
    "notes": "",
    "days_of_week": [],
    "event_date": "2026-10-21",
    "all_day": false,
    "end_date": null,
    "exception_dates": []
  }'

# All-day range
curl -X POST "$SUPABASE_URL/rest/v1/events" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "title": "Cabin weekend",
    "person_id": null,
    "start_time": null,
    "end_time": null,
    "leave_time": null,
    "notes": "",
    "days_of_week": [],
    "event_date": "2026-10-17",
    "all_day": true,
    "end_date": "2026-10-19",
    "exception_dates": []
  }'

# Skip one occurrence. Replace the array with the full list you want to keep.
curl -X PATCH "$SUPABASE_URL/rest/v1/events?id=eq.EVENT_UUID" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{"exception_dates":["2026-10-17"]}'

# Recipe card, then point a meal at it
curl -X POST "$SUPABASE_URL/rest/v1/recipes" \
  -H "apikey: $SERVICE_ROLE_KEY" \
  -H "Authorization: Bearer $SERVICE_ROLE_KEY" \
  -H "Content-Type: application/json" \
  -H "Prefer: return=representation" \
  -d '{
    "household_id": "'"$HOUSEHOLD_ID"'",
    "title": "Tomato soup and grilled cheese",
    "ingredients": ["1 can tomato soup", "butter", "sliced cheddar"],
    "steps": "Warm the soup.\nGrill the sandwiches.",
    "prep_minutes": 10,
    "cook_minutes": 15,
    "servings": 3,
    "source_url": "",
    "photo_path": ""
  }'
```

PATCH the same tables with `?id=eq.UUID` to edit. Grocery rows are `grocery_items` (`name`, `done`). The same publishable-key app subscribes to realtime changes on these tables after the schema’s publication statements succeed. Upload a recipe photo with the service role to `recipe-photos/{household_id}/{recipe_id}/{filename}` and store that path in `photo_path`. Family members can upload through the app; the bucket is not public.
