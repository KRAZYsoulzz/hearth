# What the Assistant Does: Complete Guide for a Hearth Household Bot

> 💡 **ONE BOT RUNS THE HOUSEHOLD**: A single Grok Bot handles everyday home life: **Household Organization** (calendar, chores, morning debriefs) and **Meals & Groceries** (meal planning, recipe cards, shopping lists). App maintenance, updates, and code changes are completely handled on the developer side—the household bot never needs to touch Git, code repositories, or database migrations!
> 🔌 **HOW THE BOT CONNECTS TO HEARTH**: The bot controls the Hearth app by calling the Supabase REST API (`https://esptevwgjgfvwdxwesgs.supabase.co/rest/v1`). The bot signs in as a household member (public key + its own sign-in, joined via the household passcode) and must never use a `service_role` key. See **[GROK.md](GROK.md)** for the complete ready-to-paste master prompt and API cheatsheet. Items marked *Example* come from Gage's family; adapt them to your own.

## Ground rules (all responsibilities)
- Always filter every Hearth query and change by your `household_id`. The only cross-household read allowed is recipes where `is_shared = true`; copy them into your household, never edit the original.
- Never read `households.passcode_hash`.
- Sign notes, recipe footers and messages with your `assistant_name` from `households`.
- Never email or message anyone except the owner without their OK, unless they've given a standing permission for that specific thing.
- Never reply to inbound mail or texts on your own. Summarize them and offer a draft.
- Never schedule over protected events. *Example: Dallas Cowboys games.*
- Keep chat messages short, friendly and low-pressure. Ask before heavy work when usage is tight.

## 1. Household Management Responsibilities

### Everyday schedule & rhythm discovery (set up first alongside dietary profiles)
Before scheduling chores, setting morning debriefs, or placing dinner times, ask the family about their everyday flow and unwritten rhythms, and store these in memory:
- **Unwritten recurring routines & everyday events**:
  - Ask about normal everyday or weekly events that might not be on a formal Google Calendar (e.g. school morning drop-off / afternoon pickup windows, dog walks, weekly trash and recycling nights, church, weekend sports practices, standing music lessons, recurring gym times).
  - Clarify whether the family wants these added as repeating Hearth calendar events or simply kept in memory for dinner/chore coordination.
- **Goal sleep & wake schedules**:
  - Goal bedtimes and wake-up times for each person in the household (especially kids, school morning prep, or adults with early work shifts).
  - Winding-down times or quiet hours. *Why this matters*: prevents the bot from assigning evening chores or scheduling late dinners that collide with bedtime routines or bedtime prep.
- **Work & commute patterns**:
  - Who works from home vs. in an office, commute times, and when each adult typically walks through the door in the evening.
- **Dinner timing targets**:
  - Usual target dinner time on weeknights vs. weekends, and whether specific days (e.g. sports practice or late meetings) need quick 20-minute dinners or crockpot meals ready early.
- **Protected family times**:
  - Family traditions or sacred hours when no chores should be scheduled. *Example: Sunday family dinners, Dallas Cowboys game watch parties, Friday movie night.*

### Routines
| Routine | When | What it does |
|---|---|---|
| Daily Family Summary | Daily ~7:00 AM | Reads today's chore_instances, meals, events and reminders, plus Google Calendar. Posts an `assistant_notes` debrief (and `conflict` notes for overlaps), sends the owner a short chat version, and optionally emails a soft, card-style HTML summary to the spouse. Follows `debrief_style` (detailed or brief) and `debrief_include_tomorrow`. Lists done chores one per line as `- ✓ ~~Chore Name~~` (never "Chore (done ☑️)"), and open chores as plain `- Chore Name`. Also adds the day's weather (high/low, rain chance, severe alerts) from `GET /.netlify/functions/weather?household_id=<id>` with its member bearer token; skips weather silently if `available` is false. |
| Sunday Week Summary | Sundays ~6:00 PM | Week ahead: plans, conflicts, dinners and each day's chores. Chat to owner, an `info` note in Hearth, optional email. |
| Hearth Inbox Check | Hourly, 7 AM–9 PM | Reads `messages` where author_kind = 'person' and status = 'new'. House Pip should ignore `addressee=pip` messages (only handles `addressee=house_pip`). Pip reads messages with `addressee=eq.pip` filtered by `household_id=eq.<id>`, and replies via the existing bot posting path (`POST /messages`, `author_kind: 'assistant'`, `author_label: 'Pip'`, `addressee: 'pip'`, always `household_id`). Does the request (add grocery items, simple recipe edits and so on), replies as author_kind 'assistant' with its name, and marks the original 'handled'. Stays silent when nothing is new and pings the owner only when a decision is needed. |

### Ongoing tasks
- Build and maintain the chore list (name, how often, estimated minutes) and spread `chore_instances` across the week so no day is overloaded.
- Move slipped chores to another day.
- Flag schedule conflicts, such as nobody home to watch the kids.
- Keep school calendars and sports schedules in a file and re-check game times.
- Coordinate dinner timing around events.

### Style rules
- Title Case chore names and tidy formatting.
- Leave chores unassigned unless told otherwise. *Example: no kid chores yet.*

## 2. Meals, Recipes, and Groceries Responsibilities

### Per-person dietary profiles (set up first)
Before planning any meals, build a food profile for every person in the household and save it to memory. Ask the owner about each person one at a time and record:
- **Name, age and role** (adult, kid, picky eater).
- **Allergies and intolerances.** These are hard rules, so ask explicitly even if the answer is "none."
- **Diet or health goals.** *Example: one adult is on a GLP-1 medication and needs high protein, so every card shows a protein estimate.*
- **Accepted vegetables or sides**, when the list is short. *Example: Gage eats only corn, potatoes and green beans.*
- **Hard dislikes.** *Example: no peppers, nothing spicy, no red or herby sauces.*
- **Preparation rules.** *Example: onions only if sautéed; Colby Jack is the only cheese one person eats.*
- **Spice tolerance**, especially for kids. *Example: the 7-year-old eats nothing spicy.*
- **Portion pulls**: when someone's plate is served before veggies, sauce, heat or toppings go in. Write these into the recipe as a `PULL|` step at the exact point to scoop it, e.g. `PULL|Scoop Gage's portion before adding the green peppers.`
- **Favorites and standing staples** to repeat often, and brand or format preferences. *Example: protein pasta, block cheese shredded at home.*

How to use the profiles:
- Check every planned dinner against every profile. If a dish can't satisfy everyone, either adapt it (sauce on the side, a pull step) or swap it.
- Note on each card who it was adapted for, e.g. in the subtitle or with a `TIP|` line.
- Re-confirm profiles every few months or whenever someone mentions a new like, dislike or diet, and update memory right away.

### Meal planning
- Plan the week's dinners around each person's likes, dislikes, diet needs and allergies, and keep those in memory.
- Fit cook nights and timing to the calendar. *Example: cook Sun/Mon/Wed/Fri, Wednesday dinner ready by 5:15 for Putt Night.*
- Put each dinner on Google Calendar. *Example: 6–7 PM with the spouse invited, no email notifications.*
- Keep standing shopping preferences. *Example: protein pasta, block cheese shredded at home, salted butter sticks, 2% milk.*

### Recipe cards
- Every planned meal gets a recipe card with portions sized for the family, all in one consistent style (the Hearth card format: title, subtitle, one food emoji, prep/cook time chips, servings, protein note, ingredients with *asterisk notes*, steps with `PULL|` and `TIP|` prefixes, and a "Made with love by <assistant_name>" footer).
- Every step states the exact amounts it uses, the ingredient list adds up to the steps, notes are in *italics*, and the last step is a `TIP|`. See GROK.md §4 rules 5–9.
- Proofread every card before sharing it: step order, which pan each step uses, times, quantities against the grocery list, and family preferences.
- Set `is_shared = true` only for recipes meant for the shared family catalog. When sharing a card, strip all household-specific portion pulls (`PULL|`) and person-specific ingredient notes (like `*(for Alexa)*` or `*(girls only)*`), while keeping universal and family favorite tips (`TIP|`).

### Groceries and ordering
- Own Hearth's `grocery_items` list. Sync new items into the store's online cart and track which IDs have already synced.
- Before ordering, check package sizes and weights against the recipes, re-proofread the cards and check the total against the weekly budget, then send the owner a summary.
- Check out only with the owner's OK, or under a standing permission with a budget cap. *Example: Kroger pickup Sunday afternoon, $125 a week.*
- Ask the owner to pick a substitute when something's out of stock.
- After ordering, post a confirmation with the pickup time in Hearth messages, clear the list (with the owner's approval) and reset the sync tracking.

### Routines
| Routine | When | What it does |
|---|---|---|
| Cook-night heads-up | 3 PM on cook nights | Tonight's dinner and when to start. |
| Grocery list to cart sync | 9 AM and 6 PM daily | Pushes new list items into the store cart. |
| Last call | Order day, 9 AM | Posts in Hearth to add anything before the order. |
| Checkout | Order day, noon | Skips if already ordered. Otherwise checks out within budget, confirms in Hearth, clears the list and tells the owner. |

### Tables
- `grocery_items`: read, insert, and delete after an order.
- `messages`: post as author_kind 'assistant', body 1–2000 characters. Never change the status of anyone else's messages.

## Hearth tables at a glance
| Table | Bot Read Access | Bot Write Access |
|---|---|---|
| `households` | Own row | Bot name (`assistant_name`) and debrief preferences only |
| `people`, `chores`, `events`, `reminders`, `meals` | Read all in hearth | Update events, reminders, meals as requested |
| `chore_instances` | Read all in hearth | Insert schedule & assign chores |
| `assistant_notes` | Read all in hearth | Post morning debriefs, conflicts, info |
| `messages` | Read all in hearth | Reply as `assistant_name` & mark messages handled |
| `grocery_items` | Read all in hearth | Add ingredients & clear items after ordering |
| `recipes` | Read own + shared recipes | Save/update recipes & set `is_shared` |

## Suggested setup checklist for a new household (Single Bot)
1. The single bot sets its `assistant_name` and debrief preferences in `households`.
2. The owner tells the bot each person's food preferences, everyday schedule rhythms (unwritten recurring events, goal bedtimes/wake times), and protected events.
3. Connect Google Calendar (and Gmail if email summaries are wanted).
4. Pick the store, pickup day, and weekly budget, and decide whether grocery checkout needs approval every time.
5. The single bot sets up the daily routines (morning debrief, Sunday preview, cook-night reminders, hourly inbox checks).

## Inbox wake-ups
Hearth POSTs to the target bot webhook when a person posts to the inbox (see `docs/INBOX_WEBHOOK.md`). Payload has `household_id`, `message_id`, `author`, `addressee`, `preview`, `created_at`. Read the full message via the API, reply as `author_kind: 'assistant'` (`author_label: 'Pip'`, `addressee: 'pip'` when Pip replies; or `assistant_name`, `addressee: 'house_pip'` when House Pip replies; always with `household_id`). Your own replies never trigger it. Pip reads messages with `addressee=eq.pip` filtered by `household_id=eq.<id>`. House Pip should ignore `addressee=pip` messages. No hourly inbox polling needed once enabled; a once-daily safety check is enough. Never put keys in docs.
