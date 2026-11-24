# Hearth — Apple App Store Unlisted Distribution Submission Guide

Everything in the Hearth codebase, web hosting, and screenshot sets is prepped for Apple App Review and **Unlisted App Distribution** (private direct App Store link, hidden from search/charts, no TestFlight app required, builds never expire).

---

## Step 1 — Run One-Time SQL in Supabase (Required for Guideline 5.1.1(v))

Apple requires in-app account/household deletion. Migrations `033`, `034`, and `035` are already applied; paste and run [`supabase/migrations/036_delete_household_rpc.sql`](../supabase/migrations/036_delete_household_rpc.sql) once in the **Supabase SQL Editor** (`esptevwgjgfvwdxwesgs`):

```sql
create or replace function private.delete_household(p_household uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or p_household is null or not private.is_member(p_household) then
    raise exception 'Not a member of this hearth';
  end if;
  delete from public.households where id = p_household;
end;
$$;

revoke all on function private.delete_household(uuid) from public, anon, authenticated;

create or replace function public.delete_household(p_household uuid)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.delete_household(p_household);
$$;

revoke all on function public.delete_household(uuid) from public, anon;
grant execute on function public.delete_household(uuid) to authenticated;
```

---

## Step 2 — Build & Upload the Release Binary

1. Make sure `main` is pushed to GitHub (Netlify will automatically publish `https://hilltophearth.netlify.app/privacy` and `https://hilltophearth.netlify.app/support` within ~1 minute).
2. Verify both live URLs open cleanly in a browser:
   - `https://hilltophearth.netlify.app/privacy`
   - `https://hilltophearth.netlify.app/support`
3. Trigger the GitHub Actions workflow:
   - **GitHub → Actions → Build & Upload iOS to TestFlight → Run workflow** on `main`
   - Wait ~10–15 min for GitHub Actions + ~10 min for Apple processing. That same uploaded build is what you attach to your App Store submission below.

---

## Step 3 — Fill Out App Store Connect (Copy-Paste Ready)

Open **App Store Connect → Apps → Hilltop Hearth (`6838183921`) → iOS App → 1.3.4**:

### General & URLs
- **Primary Category:** `Lifestyle`
- **Secondary Category:** `Utilities`
- **Privacy Policy URL:** `https://hilltophearth.netlify.app/privacy`
- **Support URL:** `https://hilltophearth.netlify.app/support`
- **Age Rating:** `4+` (answer "None" to all content questions)
- **Pricing & Availability:** `Free` · Available in your desired countries (e.g., United States)

### Subtitle (30 chars max)
```text
Private Family Home Organizer
```

### Promotional Text (170 chars max)
```text
Keep chores, dinner plans, recipe cards, groceries, family schedules, and household notes together in one private home shared across your family's devices.
```

### Description
```text
Hearth is a private home organizer built to keep invited families on the same page every day.

Create a private household protected by your family's passcode and share it across everyone's phones and tablets:

• Today at a Glance — See morning briefings, local weather, today's chores, tonight's dinner, and reminders in one calm view.
• Chores & Honey-Do List — Schedule recurring daily or weekly chores with individual assignees, plus keep a shared household Honey-Do list with notes, parts, and links.
• Meals, Recipe Book & Groceries — Plan dinners for the week, store styled recipe cards with ingredient scaling and optional per-serving nutrition, and send ingredients straight to your shared grocery list.
• Family Calendar — View your week or full month, add one-off or repeating family events, and optionally sync with your device calendar.
• Family Inbox & Custom Personalization — Leave notes for the household, customize avatars and family scene banners, and configure per-device push notifications.

Each household is strictly isolated in the cloud using Row-Level Security. No ads, no tracking, and no public profiles.
```

### Keywords (100 chars max)
```text
family,chores,meal planner,recipes,groceries,calendar,household,organizer,reminders,home
```

### Screenshots (Already Captured & App Store–Ready!)
All screenshots are flattened **opaque RGB PNGs (zero alpha channel)** with fictional demo data (`Maple House`):
- **iPhone 6.9" Display (`1290 × 2796` px):** Upload the 6 files from `docs/app-store/screenshots/iphone-6.9/`
- **iPad 13" Display (`2064 × 2752` px):** Upload the 6 files from `docs/app-store/screenshots/ipad-13/`

### App Privacy Questionnaire
- **Do you or your third-party partners collect data from this app?** `Yes`
  - **Photos or Videos** → App Functionality · Not Linked to User · Not Used for Tracking *(optional recipe photos, avatars, banners)*
  - **Other User Content** → App Functionality · Not Linked to User · Not Used for Tracking *(chores, meals, recipes, events, notes)*
  - **Device ID / Push Token** (Other Data Types or Device ID) → App Functionality · Not Linked to User · Not Used for Tracking *(optional push notifications)*
  - **Coarse Location** (only if user types a city for weather — no GPS collected) → App Functionality · Not Linked to User · Not Used for Tracking
- **Tracking:** `No` (no IDFA, no ads, no third-party analytics).

### App Review Information (IMPORTANT!)
- **Sign-in required:** Uncheck (or check and include the note below — users can create a fresh household directly on launch in 5 seconds!).
- **Review Notes (paste this verbatim):**
```text
INTENDED DISTRIBUTION: Unlisted App Distribution.
After submitting this version for App Review, we are submitting Apple's Unlisted App Distribution Request form so this app can be distributed via private direct link to invited families on their personal unmanaged iOS devices (not intended for broad public App Store search).

HOW TO TEST (no existing account needed):
1. On launch, tap "Create", enter any household name (e.g. "Review House") and any 8+ character passcode (e.g. "apple-review-1234"), then tap "Create the hearth".
2. Open the "Us" tab -> tap "Edit family" -> "+ Add person" to add sample family members and optionally upload a custom avatar.
3. Explore Today, Chores & Honey-Do, Meals & Recipes (add a recipe card and scale ingredients to groceries), Week/Month calendar, and Settings (gear icon) for Weather/Timezone, Push Notifications, and Calendar Sync.
4. To test permanent in-app account & household data deletion (Guideline 5.1.1(v)), open Settings (gear icon) -> scroll to "About Hearth" -> tap "Delete this hearth and all its data..." and confirm by typing the household name.

All households are strictly isolated via Postgres Row-Level Security. No ads, subscriptions, or in-app purchases exist in this app.
```

Click **Add for Review → Submit to App Review** (keep Release set to **"Manually release this version"** so it doesn't go publicly live while Apple evaluates your Unlisted request!).

---

## Step 4 — Submit Apple's Unlisted App Distribution Request Form

Immediately after submitting the build to App Review in Step 3, open Apple's official form (must be signed in as the **Account Holder**):
- **URL:** https://developer.apple.com/contact/request/unlisted-app/

Fill out the form with:
- **App Name:** `Hilltop Hearth`
- **App Apple ID:** `6838183921`
- **Bundle ID:** `com.hilltophearth.app`
- **Describe the audience and problem this app solves:**
```text
Hearth is a private household organization app built specifically for our extended family and a small circle of invited friend households to coordinate daily chores, meal planning, recipe cards, grocery lists, family schedules, and household notes. Each invited family creates or joins their own passcode-protected, database-isolated household. It is not a commercial product and is not intended for general public discovery on the App Store.
```
- **Why Unlisted App Distribution instead of Apple Business Manager / Private distribution:**
```text
Our invited families use personal, unmanaged iPhones and iPads rather than organization-managed enterprise devices, so Apple Business Manager / MDM distribution is not feasible. TestFlight requires installing a separate beta app and expires builds every 90 days. Unlisted App Distribution lets us share a private direct App Store link with invited families while keeping the app hidden from App Store search and recommendations. Access to any household's data is protected inside the app by per-household passcodes and strict Postgres Row-Level Security.
```

### What Happens Next
- Apple typically responds to Unlisted App requests within **~3 business days**.
- Once both **App Review** and **Unlisted App Distribution** are approved, click **Release** in App Store Connect.
- App Store Connect will give you a permanent direct **Unlisted App Store URL** that you can text to any family you invite!
- *(Remember: Unlisted status is permanent for App ID `6838183921` — it cannot be switched back to public later.)*
