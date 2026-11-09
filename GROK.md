# Grok Bot (House Assistant) Integration Guide

This guide specifies how Grok Bot (or any single AI agent acting as the household assistant) configures, runs, and manages a household inside the Hearth app and Supabase backend.

> 💡 **Single Bot Setup**: One single Grok Bot handles all duties for a household (daily debriefs, chore scheduling, meal planning, recipe cards, and inbox messages). You do **NOT** need to deploy or manage multiple bots.
> 📖 **Role & Behavioral Guide**: See **[PIPS_GUIDE.md](PIPS_GUIDE.md)** for dietary profile setup questions, shopping workflows, and family rules.

---

## 1. Architecture & Identity

Hearth is a multi-tenant family operating system. Each family has its own `household_id`. Every table in Supabase (`people`, `chores`, `chore_instances`, `meals`, `recipes`, `events`, `reminders`, `messages`, `assistant_notes`) is partitioned by `household_id`.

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
   - Create a bot sign-in: `POST /auth/v1/signup` with `apikey: <public key>`, body `{}`. Save the returned `refresh_token` as a secret.
   - Join the hearth: `POST /rest/v1/rpc/join_household` with `Authorization: Bearer <access_token>`, body `{"p_passcode": "<household passcode>"}`. It returns the `household_id`.
   - Each run, refresh the token: `POST /auth/v1/token?grant_type=refresh_token`, body `{"refresh_token": "..."}`.
   - 🚨 **CRITICAL: Refresh Token Rotation & Security**:
     - Supabase **rotates refresh tokens** on every refresh call (`grant_type=refresh_token`).
     - Every refresh response contains a brand new `refresh_token`.
     - You **MUST save the NEW refresh token immediately** to persistent storage upon receiving the response, before performing any other operations.
     - If saving the new refresh token fails, **STOP and HALT immediately**. Do not continue and do not attempt to reuse the previous token — Supabase flags used refresh tokens as revoked, and reusing an old one returns an `already used` rejection that breaks the session.
     - **NEVER print or log tokens**: Never output `refresh_token` or `access_token` in console logs, error traces, or chat messages.
   - 🔄 **Reconnecting Assistant**:
     - If a bot's refresh token is ever lost or rejected as "already used", use the "Reconnect assistant" button in Household Settings (Options sheet) or run `node scripts/repair-bot.mjs <passcode> [household_id]`. This signs in a fresh bot user, calls `join_household`, and yields a new refresh token to provide to the bot privately without losing any messages, notes, or history.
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
   - `GET /rest/v1/households?id=eq.<HOUSEHOLD_ID>&select=name,assistant_name,debrief_style,debrief_include_tomorrow`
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

#### Respecting Debrief Preferences:
The bot **MUST** check `debrief_style` and `debrief_include_tomorrow` from `households`:
1. **`debrief_style: 'brief'`**:
   - Keep to 2–3 warm, conversational sentences.
   - Example: *"Good morning! Pop has laundry today, and dinner is Lemon Herb Chicken around 6:30pm with Lolly cooking. Have a wonderful Tuesday!"*
2. **`debrief_style: 'detailed'`**:
   - Provide a full rundown:
     - **No Redundant Subheadings**: When the note title is ☀️ Today's Plan – [Date], do NOT start the body with a redundant 📅 Today's Plans header; list the schedule bullets directly.
     - 🧹 **Chores**: Who is on what.
     - 🍽 **Dinner**: What is cooking, prep notes, dinner time.
     - 📅 **Schedule**: Today's calendar events and any overlaps.
3. **`debrief_include_tomorrow: true`**:
   - Append a brief "Looking ahead to tomorrow" preview at the end of the note so the house is never caught by surprise.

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
