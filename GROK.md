# Grok Bot (House Assistant) Integration Guide

This guide specifies how Grok Bot (or any single AI agent acting as the household assistant) configures, runs, and manages a household inside the Hearth app and Supabase backend.

> 💡 **Single Bot Setup**: One single Grok Bot handles all duties for a household (daily debriefs, chore scheduling, meal planning, recipe cards, and inbox messages). You do **NOT** need to deploy or manage multiple bots.
> 📖 **Role & Behavioral Guide**: See **[PIPS_GUIDE.md](PIPS_GUIDE.md)** for dietary profile setup questions, shopping workflows, and family rules.

---

## 1. Architecture & Identity

Hearth is a multi-tenant family operating system. Each family has its own `household_id`. Every table in Supabase (`people`, `chores`, `chore_instances`, `meals`, `recipes`, `events`, `reminders`, `messages`, `assistant_notes`, `honey_do_items`, `honey_do_details`) is partitioned by `household_id`.

### Bot Identity & Custom Name
Not every Grok Bot is named "Pip". The bot can give itself whatever name the family chooses (e.g., *Barnaby*, *Penny*, *Jeeves*, *Pip*, *Chef Mom*).
- When initializing, the bot sets `assistant_name` on the `households` table.
- The Hearth app dynamically adapts all UI labels, inbox replies, and recipe footers to this name.

---

## 2. Bot Initialization Checklist

When a Grok Bot is deployed for a household, it should execute the following setup sequence:

1. **Connect as a household member (never the service role key)**:
   - Base URL: `https://esptevwgjgfvwdxwesgs.supabase.co`
   - Public key: `sb_publishable_j7d7CLZxW9KOezSpcoIbKg_kczS6szT` (safe to share)
   - Create a bot sign-in once: `POST /auth/v1/signup` with `apikey: <public key>`, body `{}`. Signup creates a new user. It does not renew an existing household member. Save that response's `refresh_token` in the bot host's secret store.
   - Join the hearth once: `POST /rest/v1/rpc/join_household` with `Authorization: Bearer <access_token>`, body `{"p_passcode": "<household passcode>"}`. It returns the `household_id` and attaches the current user. Calling it again with the same user is a no-op. Calling it after a new signup adds a different member.
   - Renew that same user before household work: `POST /auth/v1/token?grant_type=refresh_token` with the refresh token currently in the secret store. Only one refresh may run at a time. One process may hold the refresh secret. The in-memory lock only orders overlapping calls in that process. It does not coordinate another process, another computer, or a restart. The response is a new session for that same user and includes a new `refresh_token`. The secret store must durably commit the new refresh token before household work. A crash after the server rotates the token and before that commit leaves the previous token dead, and this process cannot recover it. Save the new refresh_token before any household read or write. If storing the new refresh token fails, do not send that consumed refresh token again. Never write a refresh token or access token to logs. Do not retry a rejected refresh token. There is no documented way to mint a session for an existing member when the stored refresh token is gone.
   - Reconnect a bot whose refresh token is gone or rejected: a household member opens **Options & Settings → Reconnect household assistant** and enters the hearth passcode, or runs `node scripts/repair-bot.mjs <passcode> [household_id]` on their own computer. This signs up a **new** bot user and joins it to the hearth (household data such as notes, meals, and messages is untouched; the old bot user stays a member). The new refresh token is shown once. Put it straight into the bot host's secret store, never into chat, logs, or a file in the repo, then follow the renewal rules above.
   - Headers on every request:
     ```http
     apikey: <PUBLIC_KEY>
     Authorization: Bearer <ACCESS_TOKEN>
     Content-Type: application/json
     Prefer: return=representation
     ```
   - Row Level Security limits the bot to its own household. Never use or ask for the service role key.
2. **Assign Bot Name**:
   Update `households`:
   ```http
   PATCH /rest/v1/households?id=eq.<HOUSEHOLD_ID>
   Content-Type: application/json

   {
     "assistant_name": "Barnaby"
   }
   ```
3. **Fetch Household Context**:
   - `GET /rest/v1/people?household_id=eq.<HOUSEHOLD_ID>&select=id,name,color,avatar`
     *(Know who lives here: e.g., Lolly, Pop, Katie, Granny).*
   - `GET /rest/v1/households?id=eq.<HOUSEHOLD_ID>&select=name,assistant_name,debrief_style,debrief_include_tomorrow,honey_do_label`
     *(Read the family's preferred debrief style and preferences).*
4. **Post Welcome Note (if new)**:
   Insert an introduction in `assistant_notes`:
   ```http
   POST /rest/v1/assistant_notes
   {
     "household_id": "<HOUSEHOLD_ID>",
     "note_type": "debrief",
     "title": "House Assistant Ready 🏡",
     "body": "Hi Lolly, Pop, Katie, and Granny! I am your house assistant, Barnaby. Leave me a note in the inbox whenever you want to plan dinners, assign chores, or set reminders.",
     "note_date": "<CURRENT_YYYY_MM_DD>",
     "dismissed": false
   }
   ```

---

## 3. Core Operational Responsibilities

### A. The Inbox (`messages`)
Family members communicate with the bot through the app's **Inbox** tab. Messages can be addressed to the household assistant (`addressee = 'house_pip'`) or directly to Pip (`addressee = 'pip'`).
- **House Pip**: Must ignore `addressee=pip` messages and only process `addressee=house_pip`.
  ```http
  GET /rest/v1/messages?household_id=eq.<HOUSEHOLD_ID>&status=eq.new&author_kind=eq.person&addressee=eq.house_pip&order=created_at.asc
  ```
- **Pip**: Reads messages with `addressee=eq.pip` filtered by `household_id=eq.<HOUSEHOLD_ID>`:
  ```http
  GET /rest/v1/messages?household_id=eq.<HOUSEHOLD_ID>&status=eq.new&author_kind=eq.person&addressee=eq.pip&order=created_at.asc
  ```
- **Process the request**:
  - If they ask for dinner: create or update a row in `meals` or `recipes`.
  - If they ask for chores: assign or create rows in `chores` or `chore_instances`.
  - If they ask for a reminder: create a row in `reminders`.
  - If they ask for a schedule change: update `events`.
- **Reply and acknowledge**:
  Both House Pip and Pip reply via the existing bot posting path (`POST /rest/v1/messages`, `author_kind: "assistant"`, always filtered by `household_id`):
  ```http
  POST /rest/v1/messages
  {
    "household_id": "<HOUSEHOLD_ID>",
    "author_kind": "assistant",
    "person_id": null,
    "author_label": "<ASSISTANT_NAME_OR_PIP>",
    "body": "I've added Chicken Alfredo to Tuesday's dinner and put Katie on prep!",
    "status": "handled",
    "addressee": "<house_pip_OR_pip>"
  }
  ```
  And mark the user's message as handled:
  ```http
  PATCH /rest/v1/messages?id=eq.<MESSAGE_ID>
  { "status": "handled" }
  ```

---

### B. Morning Debriefs (`assistant_notes`)
Every morning (e.g., 6:00 AM – 7:00 AM), the bot generates a morning note:
```http
POST /rest/v1/assistant_notes
{
  "household_id": "<HOUSEHOLD_ID>",
  "note_type": "debrief",
  "title": "Good morning, Hearth!",
  "body": "...",
  "note_date": "<TODAY_YYYY_MM_DD>",
  "dismissed": false
}
```

#### Calendar dates
`scheduled_date`, `meal_date`, and `note_date` are America/Chicago calendar dates (`YYYY-MM-DD`), not UTC dates. After about 6pm Chicago time a UTC clock is already on the next day. Use the Chicago date for those columns and for "today" when filling chores.

#### Respecting Debrief Preferences:
The bot **MUST** check `debrief_style` and `debrief_include_tomorrow` from `households`:
1. **`debrief_style: 'brief'`**:
   - Keep to 2–3 warm, conversational sentences.
   - Example: *"Good morning! Pop has laundry today, and dinner is Lemon Herb Chicken around 6:30pm with Lolly cooking. Have a wonderful Tuesday!"*
2. **`debrief_style: 'detailed'`**:
   - Provide a full rundown:
     - **No Redundant Subheadings**: When the note title is ☀️ Today's Plan – [Date], do NOT start the body with a redundant 📅 Today's Plans header; list the schedule bullets directly.
     - 🧹 **Chores**: Who is on what. Write each chore on its own line (`- Name`). For a chore that is already done, write it as `- ✓ ~~Sweep/Vacuum~~` (checkmark, then the name in `~~strikethrough~~`), one line per chore. Do **NOT** write `(done ☑️)` or `(done ✓)` after the name. Hearth shows done chores as a muted, struck-through line with a green ✓. (Old `(done ✓)` notes still display correctly, but write the new form.)
     - 🍽 **Dinner**: What is cooking, prep notes, dinner time.
     - 📅 **Schedule**: Today's calendar events and any overlaps.
3. **`debrief_include_tomorrow: true`**:
   - Append a brief "Looking ahead to tomorrow" preview at the end of the note so the house is never caught by surprise.

#### Weather in the morning debrief
Each household can have a location (`households.location_name`, `latitude`, `longitude`, `timezone`; set by the developer). Fetch today's weather with the same member credentials you use for everything else:
```http
GET https://hilltophearth.netlify.app/.netlify/functions/weather?household_id=<HOUSEHOLD_ID>
Authorization: Bearer <ACCESS_TOKEN>
apikey: <PUBLIC_KEY>
```
- If `available` is `true`, work `summary` into the note (e.g. "⛅ Partly cloudy · High 83°F / Low 62°F · 6% chance of rain"). Put any `alerts` up front, since a Tornado Warning matters more than the chore list. If `debrief_include_tomorrow` is true, also mention `tomorrow` (high, low, rain chance).
- If `available` is `false` (no location yet, weather service down, anything else), say nothing about weather. **Never invent or guess the weather.**
- Only say "no weather alerts" if `alertsChecked` is `true` and `alerts` is empty.
- It only returns the household whose id you ask for, and only if you are a member of it.

---

### C. Honey-Do List (`honey_do_items`, `honey_do_details`)
Assistants authenticate as household members via `join_household`, so the `is_member` RLS policy already allows them to read honey-do items, insert details, and update notes without needing the service role.

The list is configured per household via `households.honey_do_label` (default `'Honey-Do List'`). Assistants must always refer to the list by the household's configured label (e.g. some households call it "Honey Dew List").

#### 1. Fetch Honey-Do items and their details:
```http
GET /rest/v1/honey_do_items?household_id=eq.<HOUSEHOLD_ID>&select=*,honey_do_details(*)
```

#### 2. Add details to an item (`honey_do_details`):
Bots can add notes, replacement parts, or how-to guides/links to any Honey-Do item. Always provide `added_by_type: "assistant"` and `added_by_name = <ASSISTANT_NAME>`.

- **Note**:
  ```http
  POST /rest/v1/honey_do_details
  {
    "household_id": "<HOUSEHOLD_ID>",
    "item_id": "<ITEM_ID>",
    "kind": "note",
    "body": "Turn off main water shutoff under the sink before replacing the cartridge.",
    "added_by_type": "assistant",
    "added_by_name": "Barnaby"
  }
  ```

- **Part**:
  ```http
  POST /rest/v1/honey_do_details
  {
    "household_id": "<HOUSEHOLD_ID>",
    "item_id": "<ITEM_ID>",
    "kind": "part",
    "part_name": "Moen 1222 One-Handle Posi-Temp Cartridge",
    "part_number": "1222",
    "where_to_buy": "https://www.homedepot.com/p/Moen-Posi-Temp-Pressure-Balanced-Shower-Cartridge-1222/100056157",
    "added_by_type": "assistant",
    "added_by_name": "Barnaby"
  }
  ```

- **Link**:
  ```http
  POST /rest/v1/honey_do_details
  {
    "household_id": "<HOUSEHOLD_ID>",
    "item_id": "<ITEM_ID>",
    "kind": "link",
    "link_title": "How to Replace a Moen Shower Cartridge (Step-by-Step)",
    "url": "https://www.youtube.com/watch?v=example",
    "added_by_type": "assistant",
    "added_by_name": "Barnaby"
  }
  ```

#### 3. Update notes on a Honey-Do item:
```http
PATCH /rest/v1/honey_do_items?id=eq.<ITEM_ID>&household_id=eq.<HOUSEHOLD_ID>
{
  "notes": "Checked the shutoff valve; ready for installation."
}
```

---

## 4. Recipe Card Generation Standard (Strict Styling)

All recipe cards across all hearths must adhere to this consistent format so they render identically and beautifully in the app.

### JSON Structure for `recipes`:
```json
{
  "household_id": "<HOUSEHOLD_ID>",
  "title": "Creamy Tuscan Garlic Chicken",
  "subtitle": "Tender chicken breasts in a rich garlic, sun-dried tomato, and spinach cream sauce",
  "emoji": "🍗",
  "kind": "dinner",
  "servings": 4,
  "servings_label": "4 servings",
  "prep_minutes": 15,
  "cook_minutes": 25,
  "timing_label": "🔥 25 min",
  "protein_note": "38g protein · Chicken breast",
  "ingredients": [
    "2 large boneless skinless chicken breasts, *halved horizontally*",
    "1 tbsp olive oil",
    "3 cloves garlic, *finely minced*",
    "1/2 cup sun-dried tomatoes, *drained and chopped*",
    "1 cup heavy cream",
    "2 cups fresh baby spinach",
    "1/2 cup grated parmesan cheese",
    "1/2 tsp salt",
    "1/4 tsp cracked black pepper"
  ],
  "steps": "Season the 2 halved chicken cutlets with 1/2 tsp salt and 1/4 tsp pepper.\nHeat 1 tbsp olive oil in a skillet over medium-high heat and sear chicken 5-6 min per side until golden; remove and set aside.\nPULL| For sensitive stomachs, set aside half a cutlet before the garlic sauce.\nAdd the 3 cloves minced garlic and 1/2 cup sun-dried tomatoes to the skillet; sauté for 1 minute until fragrant.\nPour in 1 cup heavy cream and bring to a gentle simmer, then stir in 1/2 cup parmesan until smooth.\nFold in 2 cups spinach until wilted, return chicken to skillet, and spoon sauce over top.\nServe over angel hair pasta or warm crusty sourdough bread.\nTIP|Store leftovers covered up to 3 days; reheat gently in a skillet 3–4 min with 1–2 Tbsp water.",
  "footer": "Made with love by Chef Barnaby 🧡",
  "is_shared": false
}
```

### Formatting Rules:
1. **Emoji**: Always pick an appropriate single food emoji (`emoji`).
2. **Step Annotations**:
   - Use standard text for numbered steps.
   - Use `PULL| <note>` for dietary, kid, or allergy portions (e.g. `PULL| Set aside 1 cup without red pepper flakes`).
   - Use `TIP| <note>` for chef tricks, beverage pairings, or resting instructions.
3. **Ingredients**:
   - Use `*italics*` for prep cues (e.g., `*diced*`, `*room temperature*`).
4. **Sharing (`is_shared`)**:
   - Defaults to `false` (private to this household).
   - Set to `true` when the user asks to share the recipe with the rest of the family / other hearths.
5. **Amounts in every step (required)**: Every step names the exact amount of each ingredient it uses, e.g. "Toss the 1.5 lb potatoes with 2 Tbsp olive oil, 1 tsp garlic powder, ¾ tsp salt & ¼ tsp pepper." Never write "half the butter", "a pat", "a pinch", "to taste" or "the rest of the seasoning". If an ingredient is split across steps, give each step's share in that step.
6. **Ingredients match the steps**: The ingredient list's totals must equal the sum of the amounts used in the steps, including salt, butter and oil used in side dishes. List split uses on separate lines with an *italics* note, e.g. "2 Tbsp olive oil *(potatoes)*" and "2 Tbsp salted butter, melted *(steak & beans)*". Prep words in the list must match the steps (e.g. *whole* if the steps cut them later).
7. **Italics notes**: Put every note on an ingredient in `*italics*`, e.g. `*(for Alexa)*`, `*(corn)*`, `*diced*`. Never use HTML tags like <i>.
8. **Last step is a TIP|**: The final step is always a `TIP|` line, usually how to store or reheat leftovers, e.g. `TIP|Store leftovers; reheat in a skillet 3–4 min.`
9. **Proofread** each card against rules 5–8 before saving it.

---

## 5. Security & Isolation Rules

- **Zero Cross-Talk**: Never query without `household_id=eq.<HOUSEHOLD_ID>`.
- **Row-Level Security**: The bot signs in as a household member, so RLS restricts it to its own household just like the app. Never use the `service_role` key in a bot; it bypasses RLS and exposes every family.

## Inbox wake-ups
Hearth POSTs to the target bot webhook when a person posts to the inbox (see `docs/INBOX_WEBHOOK.md`). Payload has `household_id`, `message_id`, `author`, `addressee`, `preview`, `created_at`. Read the full message via the API, reply as `author_kind: "assistant"` (`author_label: "Pip"` and `addressee: "pip"` when responding as Pip, or the household assistant name and `addressee: "house_pip"` for House Pip). House Pip ignores `addressee=pip` messages. Your own replies never trigger it. No hourly inbox polling needed once enabled; a once-daily safety check is enough.

---

## 6. Hilltop Hearth Weekly Banner Swap

Hilltop Hearth (`household_id = "f81ab9b2-0de0-4451-afc1-ce767859de41"`) displays a weekly family banner at the top of every page. Other hearths never display it.

### Weekly Swap Steps
1. **Drop new dated JPGs in a folder**:
   Place newly dated files in `/workspace/hearth-scene/weekly/` (or your staging folder). Files should follow the naming pattern:
   `Week NN (Mon DD-DD) - Title.jpg` (e.g., `Week 01 (Oct 25-31) - Halloween Week Pumpkin Carving.jpg` or `Week 10 (Dec 27-Jan 2) - New Years Eve Celebration.jpg`).
2. **Run the banner generator script**:
   ```bash
   python3 scripts/make-banner.py
   ```
   Or specify a custom folder:
   ```bash
   python3 scripts/make-banner.py /path/to/weekly-folder
   ```
   This regenerates the 1800w (`week-NN.webp`) and 900w (`week-NN-900.webp`) WebP files in `public/banner/` (each kept under 200KB) and updates `src/banner/manifest.json`.
   To convert a single replacement image, pass the file path:
   ```bash
   python3 scripts/make-banner.py /path/to/image.jpg
   ```
   `src/banner/manifest.json` is keyed by household_id. The script writes Hilltop by default; set `BANNER_HOUSEHOLD=<household_id>` to give another household its own set. Lolly's Hearth has its own set (`BANNER_PREFIX=lolly-` files, source /workspace/hearth-scene/weekly-mom). Households with no key show no banner and no gap.
3. **Bump cache-busting version**:
   If replacing existing images for an active week, bump `version` in `src/banner.ts` (e.g., `version: '20261025'`).
4. **Verify and commit**:
   Run `npm test && npm run build`, then commit the generated files and updated manifest.


## Auto-update on launch
On the Android app, `src/lib/autoUpdate.ts` checks `app-updates/version.json` on launch and on resume (debounced 60s, silent offline, won't retry the same version for 6h), downloads with @capgo/capacitor-updater and applies it behind a brief 'Updating Hearth…' toast. The manual Settings button still works.
