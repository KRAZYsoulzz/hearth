import { formatClock, formatDue } from '../dates.ts'
import { resolveTimeMood } from '../lib/experience.ts'
import type { CalendarEvent, Chore, ChoreInstance, Meal, Person, Recipe, Reminder } from '../types.ts'
import { PersonMark } from './Face.tsx'

export interface TodayHeroProps {
  today: string
  householdName: string
  chores: ChoreInstance[]
  choreMap: Map<string, Chore>
  doneCount: number
  meals: Meal[]
  recipes: Recipe[]
  events: CalendarEvent[]
  reminders: Reminder[]
  people: Person[]
  onToggleChoreDone: (instance: ChoreInstance, choreName: string) => void
  onOpenRecipe: (meal: Meal) => void
  onOpenMealsTab: () => void
  onOpenEvent: (event: CalendarEvent) => void
  onCompleteReminder: (id: string) => void
  onJump: (id: string) => void
}

/** 1. Kitchen Table: Asymmetric Editorial Newspaper Bento + Quick-Stamp Open Chores */
export function KitchenTodayHero(p: TodayHeroProps) {
  const tonight = p.meals[0] ?? null
  const tonightRecipe = tonight?.recipeId ? p.recipes.find((r) => r.id === tonight.recipeId) : null
  const openChores = p.chores.filter((c) => c.status !== 'done')

  return (
    <div className="kitchen-frontpage">
      <div className="kitchen-bento">
        <button
          type="button"
          className="kitchen-lead-ticket"
          onClick={() => {
            if (tonight && tonightRecipe) p.onOpenRecipe(tonight)
            else if (tonight) p.onJump('today-dinner')
            else p.onOpenMealsTab()
          }}
        >
          <span className="kitchen-kicker">ON THE MENU TONIGHT</span>
          <strong className="kitchen-lead-title">
            {tonight ? tonight.title : 'Kitchen is open'}
          </strong>
          <span className="kitchen-lead-meta">
            {tonight
              ? `${tonight.dinnerTime ? formatClock(tonight.dinnerTime) : 'Tonight'}${tonightRecipe ? ' · Tap for recipe' : ''}`
              : 'Tap to plan tonight’s dinner'}
          </span>
          {tonight && tonight.cookIds.length > 0 && (
            <span className="kitchen-lead-cooks">
              {tonight.cookIds.map((id) => {
                const person = p.people.find((x) => x.id === id)
                return person ? <PersonMark key={id} person={person} size={22} /> : null
              })}
            </span>
          )}
        </button>

        <div className="kitchen-side-stack">
          <button
            type="button"
            className={`kitchen-slip${p.chores.length > 0 && p.doneCount === p.chores.length ? ' is-stamped' : ''}`}
            onClick={() => p.onJump('today-chores')}
          >
            <span className="kitchen-kicker">CHORES</span>
            <strong className="kitchen-big-num">
              {p.chores.length === 0 ? 'Clear' : `${p.doneCount}/${p.chores.length}`}
            </strong>
            {p.chores.length > 0 && p.doneCount === p.chores.length && (
              <span className="kitchen-mini-stamp" aria-hidden="true">DONE</span>
            )}
          </button>
          <button
            type="button"
            className="kitchen-slip"
            onClick={() => p.onJump('today-plans')}
          >
            <span className="kitchen-kicker">AGENDA</span>
            <strong className="kitchen-big-num">
              {p.events.length === 0 ? 'Open' : `${p.events.length} ${p.events.length === 1 ? 'plan' : 'plans'}`}
            </strong>
          </button>
        </div>
      </div>

      {openChores.length > 0 && (
        <div className="kitchen-chore-deck-wrap">
          <span className="kitchen-kicker">QUICK STAMP · {openChores.length} LEFT</span>
          <div className="kitchen-chore-deck" role="list" aria-label="Quick stamp chores">
            {openChores.map((inst) => {
              const chore = p.choreMap.get(inst.choreId)
              if (!chore) return null
              return (
                <button
                  key={inst.id}
                  type="button"
                  role="listitem"
                  className="kitchen-deck-card"
                  onClick={() => p.onToggleChoreDone(inst, chore.name)}
                >
                  <strong>{chore.name}</strong>
                  <span className="kitchen-deck-foot">
                    <span>{chore.durationMinutes}m</span>
                    <span className="kitchen-deck-cta">Stamp ✓</span>
                  </span>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

/** 2. Glass Hearth: Spatial 2-Column Frosted Bento with Liquid Ring */
export function GlassTodayBento(p: TodayHeroProps) {
  const pct = p.chores.length > 0 ? Math.round((p.doneCount / p.chores.length) * 100) : 100
  const r = 22
  const circ = 2 * Math.PI * r
  const offset = circ * (1 - pct / 100)
  const tonight = p.meals[0] ?? null
  const tonightRecipe = tonight?.recipeId ? p.recipes.find((rec) => rec.id === tonight.recipeId) : null

  return (
    <div className="glass-bento">
      <button
        type="button"
        className={`glass-tile glass-tile-ring${p.chores.length > 0 && p.doneCount === p.chores.length ? ' is-complete' : ''}`}
        onClick={() => p.onJump('today-chores')}
      >
        <div className="glass-ring-wrap">
          <svg width="56" height="56" viewBox="0 0 56 56" aria-hidden="true">
            <circle className="glass-ring-bg" cx="28" cy="28" r={r} fill="none" strokeWidth="5" />
            <circle
              className={`glass-ring-fill${pct === 100 ? ' is-done' : ''}`}
              cx="28"
              cy="28"
              r={r}
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={circ}
              strokeDashoffset={offset}
              transform="rotate(-90 28 28)"
            />
          </svg>
          <span className="glass-ring-pct">{pct}%</span>
        </div>
        <div className="glass-tile-copy">
          <span className="glass-kicker">Chores</span>
          <strong>
            {p.chores.length === 0 ? 'All clear' : `${p.doneCount} of ${p.chores.length}`}
          </strong>
        </div>
      </button>

      <button
        type="button"
        className="glass-tile glass-tile-dinner"
        onClick={() => {
          if (tonight && tonightRecipe) p.onOpenRecipe(tonight)
          else if (tonight) p.onJump('today-dinner')
          else p.onOpenMealsTab()
        }}
      >
        <span className="glass-dinner-emoji" aria-hidden="true">
          {tonightRecipe?.emoji || '🍽️'}
        </span>
        <div className="glass-tile-copy">
          <span className="glass-kicker">{tonight?.dinnerTime ? `Dinner · ${formatClock(tonight.dinnerTime)}` : 'Dinner'}</span>
          <strong>{tonight ? tonight.title : 'Plan tonight'}</strong>
        </div>
      </button>

      <button
        type="button"
        className="glass-tile glass-tile-wide"
        onClick={() => p.onJump('today-plans')}
      >
        <span className="glass-kicker">Schedule</span>
        <strong>
          {p.events.length === 0 ? 'Open day' : `${p.events.length} ${p.events.length === 1 ? 'plan' : 'plans'}`}
          {p.reminders.length > 0 ? ` · ${p.reminders.length} reminder${p.reminders.length === 1 ? '' : 's'}` : ''}
        </strong>
      </button>
    </div>
  )
}

/** 3. Hearth OS: Unified Chronological Swiss Day Timeline */
export function OsTodayTimeline(p: TodayHeroProps) {
  type TimelineRow = {
    id: string
    sortKey: number
    timeLabel: string
    kind: 'event' | 'dinner' | 'reminder' | 'chore'
    title: string
    meta: string
    done: boolean
    onAction: () => void
    actionLabel?: string
  }

  const parseMin = (hhmm?: string | null): number | null => {
    if (!hhmm) return null
    const m = hhmm.match(/^(\d{1,2}):(\d{2})/)
    if (!m) return null
    return Number(m[1]) * 60 + Number(m[2])
  }

  const rows: TimelineRow[] = []

  for (const ev of p.events) {
    const mins = parseMin(ev.startTime)
    rows.push({
      id: `ev-${ev.id}`,
      sortKey: mins ?? 24 * 60 + 10,
      timeLabel: ev.startTime ? (formatClock(ev.startTime) ?? 'ALL DAY') : 'ALL DAY',
      kind: 'event',
      title: ev.title,
      meta: ev.notes || 'Schedule',
      done: false,
      onAction: () => p.onOpenEvent(ev),
      actionLabel: 'Open',
    })
  }

  for (const rem of p.reminders) {
    const d = new Date(rem.dueAt)
    const mins = Number.isNaN(d.getTime()) ? 24 * 60 + 20 : d.getHours() * 60 + d.getMinutes()
    rows.push({
      id: `rem-${rem.id}`,
      sortKey: mins,
      timeLabel: formatDue(rem.dueAt),
      kind: 'reminder',
      title: rem.body,
      meta: 'Reminder',
      done: false,
      onAction: () => p.onCompleteReminder(rem.id),
      actionLabel: 'Done',
    })
  }

  for (const meal of p.meals) {
    const mins = parseMin(meal.dinnerTime) ?? 18 * 60
    const recipe = meal.recipeId ? p.recipes.find((r) => r.id === meal.recipeId) : null
    rows.push({
      id: `meal-${meal.id}`,
      sortKey: mins,
      timeLabel: meal.dinnerTime ? (formatClock(meal.dinnerTime) ?? 'DINNER') : 'DINNER',
      kind: 'dinner',
      title: meal.title,
      meta: recipe ? 'Recipe linked' : 'Dinner',
      done: false,
      onAction: () => (recipe ? p.onOpenRecipe(meal) : p.onJump('today-dinner')),
      actionLabel: recipe ? 'Recipe' : 'View',
    })
  }

  for (const inst of p.chores) {
    const chore = p.choreMap.get(inst.choreId)
    if (!chore) continue
    rows.push({
      id: `chore-${inst.id}`,
      sortKey: inst.status === 'done' ? 25 * 60 + 50 : 25 * 60,
      timeLabel: `${chore.durationMinutes}M`,
      kind: 'chore',
      title: chore.name,
      meta: inst.status === 'done' ? 'Completed' : inst.status === 'in_progress' ? 'In progress' : 'Chore',
      done: inst.status === 'done',
      onAction: () => p.onToggleChoreDone(inst, chore.name),
    })
  }

  rows.sort((a, b) => a.sortKey - b.sortKey)

  return (
    <section className="os-timeline-card" aria-label="Unified chronological day stream">
      <div className="os-timeline-head">
        <span className="os-mono-kicker">CHRONOLOGICAL STREAM</span>
        <span className="os-mono-count">{rows.length} ITEMS</span>
      </div>
      {rows.length === 0 ? (
        <p className="os-timeline-empty">CLEAR DAY — ZERO ITEMS SCHEDULED</p>
      ) : (
        <ol className="os-timeline-list">
          {rows.map((row) => (
            <li key={row.id} className={`os-tl-row is-${row.kind}${row.done ? ' is-done' : ''}`}>
              <span className="os-tl-time">{row.timeLabel}</span>
              <span className="os-tl-rail" aria-hidden="true">
                <i className="os-tl-node" />
              </span>
              <div className="os-tl-main">
                <strong>{row.title}</strong>
                <span>{row.meta}</span>
              </div>
              {row.kind === 'chore' ? (
                <button
                  type="button"
                  className={`os-switch${row.done ? ' is-on' : ''}`}
                  aria-pressed={row.done}
                  aria-label={`Mark ${row.title} ${row.done ? 'not done' : 'done'}`}
                  onClick={row.onAction}
                >
                  <i />
                </button>
              ) : (
                <button type="button" className="os-tl-btn" onClick={row.onAction}>
                  {row.actionLabel}
                </button>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}

/** 4. Storybook Hearth: Arched Lantern Hero + Hearth Fire Meter */
export function StorybookTodayHero(p: TodayHeroProps) {
  const mood = resolveTimeMood()
  const moodCopy =
    mood === 'morning'
      ? 'Morning light in the kitchen'
      : mood === 'day'
        ? 'A warm day unfolding'
        : mood === 'evening'
          ? 'Lanterns lit for evening'
          : 'Quiet embers tonight'
  const pct = p.chores.length > 0 ? Math.round((p.doneCount / p.chores.length) * 100) : 100
  const tonight = p.meals[0] ?? null
  const tonightRecipe = tonight?.recipeId ? p.recipes.find((r) => r.id === tonight.recipeId) : null

  return (
    <div className="sb-hero-stack">
      <div className="sb-arch-card">
        <div className="sb-lantern-emblem" aria-hidden="true">
          <svg width="36" height="36" viewBox="0 0 36 36" fill="none">
            <circle cx="18" cy="18" r="16" fill="currentColor" fillOpacity="0.1" />
            <path
              d="M18 8c2.8 4.2 6.5 6.8 6.5 11.4A6.5 6.5 0 0 1 18 26a6.5 6.5 0 0 1-6.5-6.6C11.5 14.8 15.2 12.2 18 8Z"
              fill="#e07a4c"
              fillOpacity="0.88"
            />
            <path
              d="M18 14.2c1.4 2.1 3.1 3.4 3.1 5.6a3.1 3.1 0 0 1-6.2 0c0-2.2 1.7-3.5 3.1-5.6Z"
              fill="#ffcf70"
            />
          </svg>
        </div>
        <p className="sb-mood-line">{moodCopy}</p>
        <div className="sb-hero-metrics">
          <button type="button" className="sb-pill" onClick={() => p.onJump('today-chores')}>
            <span>🔥</span>
            <strong>{p.chores.length === 0 ? 'All quests done' : `${p.doneCount}/${p.chores.length} quests`}</strong>
          </button>
          <button
            type="button"
            className="sb-pill is-warm"
            onClick={() => {
              if (tonight && tonightRecipe) p.onOpenRecipe(tonight)
              else if (tonight) p.onJump('today-dinner')
              else p.onOpenMealsTab()
            }}
          >
            <span>{tonightRecipe?.emoji || '🍲'}</span>
            <strong>{tonight ? tonight.title : 'Plan feast'}</strong>
          </button>
          <button type="button" className="sb-pill" onClick={() => p.onJump('today-plans')}>
            <span>📜</span>
            <strong>{p.events.length === 0 ? 'Open day' : `${p.events.length} plans`}</strong>
          </button>
        </div>
        <div className="sb-fire-bar" aria-label={`Hearth fire ${pct}%`}>
          <div className="sb-fire-fill" style={{ width: `${Math.max(12, pct)}%` }} />
        </div>
      </div>
    </div>
  )
}
