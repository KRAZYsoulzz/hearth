# Hearth 🏡

Hearth keeps a family's chores, dinners, the week, recipes, and inbox in one cozy little house.

It runs as a Progressive Web App (PWA) and as a native Android APK (built with Capacitor), powered by Supabase for realtime multi-household sync and autonomous AI assistant agents (like Grok Bot).

---

## 🤖 For Grok Bots & AI Agents
If you are an AI assistant / Grok Bot managing a household:
- **[PIPS_GUIDE.md](PIPS_GUIDE.md)**: Complete guide to what the Pips do — role divisions (House Pip, Chef Pip, Code Pip), dietary profile setup, meal planning, grocery ordering, and family scheduling rules.
- **[GROK.md](GROK.md)**: Technical API specifications, Supabase REST endpoints, JSON schemas, headers, and database query specs.

---

## ✨ Key Features
- **Today & Week**: Daily agenda, meals, chore schedule, and calendar events.
- **Recipe Book & Sharing**: Structured recipe cards with prep/cook chips, dietary pull-outs, chef tips, and cross-household recipe sharing.
- **House Assistant & Inbox**: Two-way family messaging with your AI bot ("House Pip", "Barnaby", etc.) for planning and debriefs.
- **Native Android Calendar Sync**: Pulls device and Google Calendar events into Hearth with smart avatar matching and deduplication.
- **Options & Settings**: Calendar sync controls, morning debrief style (Detailed vs. Brief), tomorrow preview toggle, and family sharing.
- **Cozy 3D Living Room**: Interactive 3D scene (Three.js / React Three Fiber) with Pixar-style family avatars and chore charms.

---

## 🚀 Development & Build

### Install dependencies
```bash
npm install
```

### Run local dev server
```bash
npm run dev
```

### Build Web / PWA
```bash
npm run build
```

### Build Android APK
```bash
npm run build:apk
```
The compiled APK will be at `hearth.apk` in the project root.

---

## 🗄️ Database Setup (Supabase)
1. Run `supabase/schema.sql` in your Supabase SQL editor.
2. Run any additive migrations in `supabase/migrations/` sequentially.
3. Enable Anonymous sign-ins under **Authentication → Providers**.
