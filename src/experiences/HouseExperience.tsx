import { useEffect, useState } from 'react'
import { formatClock, formatDue, formatLong, greeting } from '../dates.ts'
import { dueChoresOn } from '../lib/dueChores.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import { playSealChime, playSoftTap } from '../lib/manorSound.ts'
import { fetchWeather, type WeatherResult } from '../lib/weather.ts'
import { resolveTimeMood } from '../lib/experience.ts'
import { dueReminders, eventsOnDate, visibleNotes } from '../schedule.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import type { ChoreInstance, Meal, Repeat } from '../types.ts'
import { DinnerRouletteSheet } from '../components/DinnerRouletteSheet.tsx'
import { PaletteIcon } from '../components/ExperiencePicker.tsx'
import { PersonMark } from '../components/Face.tsx'
import { FormattedNote } from '../components/FormattedNote.tsx'
import { RecipeCard } from '../components/RecipeCard.tsx'
import { GearIcon, PersonMultiChips, Sheet } from '../components/bits.tsx'
import type { WorldProps } from './worldTypes.ts'
import {
  DockIcon,
  HearthFlameGauge,
  ManorDiorama,
  ROOM_ART,
  WaxSealStamp,
  type ManorRoomId,
} from './manor/ManorArt.tsx'
import {
  ManorCalendarRoom,
  ManorKitchenRoom,
  ManorParlorRoom,
  ManorQuestsRoom,
} from './manor/ManorRooms.tsx'

function defaultDueLocal(): string {
  const d = new Date()
  d.setMinutes(0, 0, 0)
  d.setHours(d.getHours() + 2)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

/**
 * FLAGSHIP WORLD: HEARTH MANOR
 * Hand-crafted animated cutaway storybook cottage diorama, live-reactive hearth fireplace,
 * swinging pendulum clock, steaming copper kitchen pot, clickable cottage rooms, royal wax seals
 * with golden starbursts, wicker Market Basket flow, and locked-viewport Hearth Parlor chat.
 */
export function HouseExperience(p: WorldProps) {
  const api = useHousehold()
  const data = api.data

  const [room, setRoom] = useState<ManorRoomId>(() => {
    if (p.tab === 'chores') return 'quests'
    if (p.tab === 'meals') return 'kitchen'
    if (p.tab === 'week') return 'calendar'
    if (p.tab === 'us') return 'parlor'
    return 'home'
  })
  const [filterPersonId, setFilterPersonId] = useState<string | null>(null)
  const [weather, setWeather] = useState<WeatherResult | null>(null)
  const [mailboxOpen, setMailboxOpen] = useState(false)
  const [rouletteOpen, setRouletteOpen] = useState(false)
  const [recipeMeal, setRecipeMeal] = useState<Meal | null>(null)
  const [assignChore, setAssignChore] = useState<ChoreInstance | null>(null)
  const [burstId, setBurstId] = useState<string | null>(null)
  const [remBody, setRemBody] = useState('')
  const [remDue, setRemDue] = useState(() => defaultDueLocal())
  const [remRepeat, setRemRepeat] = useState<Repeat>('none')

  const [isDarkTheme, setIsDarkTheme] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark',
  )
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
    const root = document.documentElement
    const obs = new MutationObserver(() => setIsDarkTheme(root.dataset.theme === 'dark'))
    obs.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => obs.disconnect()
  }, [])

  const householdId = data?.household.id
  useEffect(() => {
    if (!householdId) return
    let alive = true
    void fetchWeather(householdId).then((res) => {
      if (alive) setWeather(res)
    })
    return () => { alive = false }
  }, [householdId])

  if (!data) return null

  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const mood = resolveTimeMood()
  const isNight = mood === 'night' || isDarkTheme
  const isEvening = !isNight && mood === 'evening'

  const allTodayChores = dueChoresOn(data, p.today).instances
  const todayChores = filterPersonId
    ? allTodayChores.filter((i) => i.assigneeIds.includes(filterPersonId))
    : allTodayChores
  const choresDone = todayChores.filter((i) => i.status === 'done').length
  const choresPct = todayChores.length > 0 ? Math.round((choresDone / todayChores.length) * 100) : 100
  const openChores = todayChores.filter((i) => i.status !== 'done')

  const tonight = data.meals.find((m) => m.date === p.today) ?? null
  const tonightRecipe = tonight?.recipeId ? data.recipes.find((r) => r.id === tonight.recipeId) ?? null : null
  const groceriesLeft = data.groceries.filter((g) => !g.done).length
  const events = filterHiddenEvents(eventsOnDate(data.events, p.today))
  const nextEvent = events[0] ?? null
  const reminders = dueReminders(data.reminders, p.today, data.household.timezone)
  const notes = visibleNotes(data.notes, p.today)
  const mailCount = reminders.length + notes.length
  const latestMsg = data.messages[data.messages.length - 1]

  const goRoom = (next: ManorRoomId) => {
    navigator.vibrate?.(10)
    playSoftTap()
    setRoom(next)
    if (next === 'home') p.onSelectTab('today')
    else if (next === 'quests') p.onSelectTab('chores')
    else if (next === 'kitchen') p.onSelectTab('meals', 'plan')
    else if (next === 'calendar') p.onSelectTab('week')
    else if (next === 'parlor') p.onSelectTab('us')
  }

  const handlePorchSeal = (inst: ChoreInstance, choreName: string) => {
    navigator.vibrate?.([14, 40, 18])
    api.setInstance(inst.id, { status: 'done' })
    const allSealedNow = choresDone + 1 >= todayChores.length
    playSealChime(allSealedNow)
    setBurstId(inst.id)
    window.setTimeout(() => setBurstId((cur) => (cur === inst.id ? null : cur)), 650)
    p.onCelebrate(choreName)
  }

  const weatherShort = weather?.available && weather.high != null
    ? `${weather.emoji ? `${weather.emoji} ` : ''}${Math.round(weather.high)}°${weather.condition ? ` · ${weather.condition}` : ''}`
    : null

  const isParlor = room === 'parlor'

  return (
    <div className={`world-manor${isParlor ? ' is-parlor-lock' : ''}`}>
      {/* Brass & Cream Floating Storybook Top Bar */}
      <header className="manor-topbar">
        <button
          type="button"
          className="manor-sync-pill"
          onClick={p.onRefresh}
          title="Tap to refresh"
        >
          <span className={`manor-sync-dot${api.mode === 'local' ? ' is-local' : ''}`} />
          <span>{weather?.available && weather.high != null ? `${Math.round(weather.high)}°` : (api.mode === 'local' ? 'Local' : 'Live')}</span>
        </button>

        <button type="button" className="manor-crest-title" onClick={() => goRoom('home')}>
          <span className="manor-crest-star" aria-hidden="true">✦</span>
          <strong>{data.household.name || 'Hearth Manor'}</strong>
        </button>

        <div className="manor-top-actions">
          <button
            type="button"
            className="manor-round-btn"
            onClick={p.onOpenStyle}
            aria-label="Switch app style and layout"
            title="Switch app style"
          >
            <PaletteIcon size={16} />
          </button>
          <button
            type="button"
            className="manor-round-btn"
            onClick={p.onOpenOptions}
            aria-label="Options and settings"
            title="Options and settings"
          >
            <GearIcon size={16} />
          </button>
        </div>
      </header>

      <main className={`manor-stage${isParlor ? ' is-parlor-stage' : ''}`} key={room}>
        {room === 'home' && (
          <div className="manor-hub">
            {/* 1. Living Hand-Crafted Animated Cutaway Cottage Diorama */}
            <ManorDiorama
              isNight={isNight}
              isEvening={isEvening}
              dateLabel={formatLong(p.today)}
              greetingText={greeting()}
              weatherLabel={weatherShort}
              choresDone={choresDone}
              choresTotal={todayChores.length}
              choresPct={choresPct}
              tonightLabel={tonight?.title ?? null}
              groceriesLeft={groceriesLeft}
              nextEventLabel={nextEvent?.title ?? null}
              eventsCount={events.length}
              unreadCount={p.badge}
              mailCount={mailCount}
              onEnterRoom={(r) => goRoom(r)}
              onOpenMailbox={() => { playSoftTap(); setMailboxOpen(true) }}
            />

            {/* 2. Live Hearth Flame Warmth Strip + Mailbox & Spin Medallions */}
            <section className="manor-flame-strip" aria-label="Hearth status">
              <HearthFlameGauge pct={choresPct} done={choresDone} total={todayChores.length} />
              <div className="manor-flame-copy">
                <strong>
                  {todayChores.length === 0
                    ? 'Hearth is resting peacefully'
                    : choresDone === todayChores.length
                      ? 'Hearth is blazing golden!'
                      : `Hearth flame at ${choresPct}%`}
                </strong>
                <span>
                  {todayChores.length === 0
                    ? 'No quests scheduled today'
                    : `${choresDone} of ${todayChores.length} quests sealed today`}
                </span>
              </div>
              <button
                type="button"
                className={`manor-mail-chip${mailCount > 0 ? ' has-mail' : ''}`}
                onClick={() => { playSoftTap(); setMailboxOpen(true) }}
                aria-label="Open Mailbox"
              >
                <span>Mail</span>
                {mailCount > 0 && <b>{mailCount}</b>}
              </button>
            </section>

            {/* 3. Family Presence Crest Filter Bar */}
            <div className="manor-crest-bar" role="group" aria-label="Filter by family member">
              <button
                type="button"
                className={`manor-family-pill${filterPersonId === null ? ' is-on' : ''}`}
                onClick={() => { playSoftTap(); setFilterPersonId(null) }}
              >
                <span className="manor-family-all">✦</span>
                <span>All</span>
              </button>
              {people.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  className={`manor-family-pill${filterPersonId === person.id ? ' is-on' : ''}`}
                  onClick={() => { playSoftTap(); setFilterPersonId((cur) => (cur === person.id ? null : person.id)) }}
                >
                  <PersonMark person={person} size={24} />
                  <span>{person.name}</span>
                </button>
              ))}
            </div>

            {/* 4. 2x2 Full-Bleed Painted Room Portal Cards */}
            <section className="manor-portal-grid" aria-label="Manor rooms">
              <button type="button" className="manor-portal is-kitchen" onClick={() => goRoom('kitchen')}>
                <img src={ROOM_ART.kitchen} alt="" className="manor-portal-art" />
                <span className="manor-portal-scrim" aria-hidden="true" />
                <div className="manor-portal-top">
                  <span className="manor-portal-tag">Kitchen</span>
                  <span className="manor-portal-badge">{groceriesLeft} list</span>
                </div>
                <div className="manor-portal-foot">
                  <strong className="manor-portal-main">
                    {tonight ? tonight.title : 'Plan tonight’s feast'}
                  </strong>
                  <span className="manor-portal-sub">
                    {tonight?.dinnerTime ? `Dinner at ${formatClock(tonight.dinnerTime)}` : 'Tap to cook or shop'}
                  </span>
                </div>
              </button>

              <button type="button" className="manor-portal is-quests" onClick={() => goRoom('quests')}>
                <img src={ROOM_ART.quests} alt="" className="manor-portal-art" />
                <span className="manor-portal-scrim" aria-hidden="true" />
                <div className="manor-portal-top">
                  <span className="manor-portal-tag">Quest Board</span>
                  <span className="manor-portal-badge">{choresDone}/{todayChores.length}</span>
                </div>
                <div className="manor-portal-foot">
                  <strong className="manor-portal-main">
                    {todayChores.length === 0
                      ? 'Peaceful day'
                      : openChores.length === 0
                        ? 'All sealed!'
                        : `${openChores.length} quest${openChores.length === 1 ? '' : 's'} left`}
                  </strong>
                  <span className="manor-portal-sub">Wax seals &amp; Honey-Do</span>
                </div>
              </button>

              <button type="button" className="manor-portal is-calendar" onClick={() => goRoom('calendar')}>
                <img src={ROOM_ART.calendar} alt="" className="manor-portal-art" />
                <span className="manor-portal-scrim" aria-hidden="true" />
                <div className="manor-portal-top">
                  <span className="manor-portal-tag">Clock Hall</span>
                  <span className="manor-portal-badge">{events.length} today</span>
                </div>
                <div className="manor-portal-foot">
                  <strong className="manor-portal-main">
                    {nextEvent ? nextEvent.title : 'Open schedule'}
                  </strong>
                  <span className="manor-portal-sub">
                    {nextEvent?.startTime ? formatClock(nextEvent.startTime) : 'Tap to view the week'}
                  </span>
                </div>
              </button>

              <button type="button" className="manor-portal is-parlor" onClick={() => goRoom('parlor')}>
                <img src={ROOM_ART.parlor} alt="" className="manor-portal-art" />
                <span className="manor-portal-scrim" aria-hidden="true" />
                <div className="manor-portal-top">
                  <span className="manor-portal-tag">Parlor</span>
                  {p.badge > 0
                    ? <span className="manor-portal-badge is-alert">{p.badge} new</span>
                    : <span className="manor-portal-badge">Pip</span>}
                </div>
                <div className="manor-portal-foot">
                  <strong className="manor-portal-main">
                    {latestMsg ? latestMsg.body : 'Chat with House Pip'}
                  </strong>
                  <span className="manor-portal-sub">Family notes &amp; assistant</span>
                </div>
              </button>
            </section>

            {/* 5. Quick Porch Actions: Cook / Spin Dinner */}
            <div className="manor-porch-actions">
              {tonight && tonightRecipe ? (
                <button
                  type="button"
                  className="manor-action-btn is-ember"
                  onClick={() => { playSoftTap(); setRecipeMeal(tonight) }}
                >
                  Cook Tonight&apos;s Recipe
                </button>
              ) : (
                <button
                  type="button"
                  className="manor-action-btn is-ember"
                  onClick={() => goRoom('kitchen')}
                >
                  Market Basket{groceriesLeft > 0 ? ` (${groceriesLeft})` : ''}
                </button>
              )}
              <button
                type="button"
                className="manor-action-btn is-gold"
                onClick={() => { playSoftTap(); setRouletteOpen(true) }}
              >
                Dinner Roulette
              </button>
            </div>

            {/* 6. Front Porch Quick-Seal Quests */}
            {openChores.length > 0 && (
              <section className="manor-porch-quests" aria-label="Quick seal open quests">
                <div className="manor-section-head">
                  <span>TAP WAX SEAL TO COMPLETE</span>
                  <button type="button" className="manor-text-action" onClick={() => goRoom('quests')}>
                    Full Board ›
                  </button>
                </div>
                {openChores.slice(0, 4).map((inst) => {
                  const chore = data.chores.find((c) => c.id === inst.choreId)
                  if (!chore) return null
                  const owner = people.find((x) => x.id === inst.assigneeIds[0])
                  return (
                    <div key={inst.id} className="manor-parchment-card">
                      <span className="manor-brass-tack" aria-hidden="true" />
                      <WaxSealStamp
                        done={false}
                        bursting={burstId === inst.id}
                        label={`Seal ${chore.name} done`}
                        onClick={() => handlePorchSeal(inst, chore.name)}
                      />
                      <div className="manor-quest-body">
                        <strong>{chore.name}</strong>
                        <span className="manor-quest-dur">{chore.durationMinutes} min</span>
                      </div>
                      <button
                        type="button"
                        className="manor-crest-btn"
                        onClick={() => setAssignChore(inst)}
                        aria-label={`Assign ${chore.name}`}
                      >
                        {owner
                          ? <PersonMark person={owner} size={28} />
                          : <span className="manor-crest-any">Any</span>}
                      </button>
                    </div>
                  )
                })}
              </section>
            )}
          </div>
        )}

        {room === 'quests' && <ManorQuestsRoom world={p} onBack={() => goRoom('home')} />}
        {room === 'kitchen' && (
          <ManorKitchenRoom
            world={p}
            initialSub={p.mealsSubView}
            onBack={() => goRoom('home')}
            onOpenRoulette={() => setRouletteOpen(true)}
          />
        )}
        {room === 'calendar' && <ManorCalendarRoom world={p} onBack={() => goRoom('home')} />}
        {room === 'parlor' && <ManorParlorRoom world={p} onBack={() => goRoom('home')} />}
      </main>

      {/* Carved Wood & Brass Floating Bottom Dock with Custom Duotone Icons */}
      <nav className="manor-dock" aria-label="Hearth Manor navigation">
        <button type="button" className={room === 'quests' ? 'is-on' : ''} onClick={() => goRoom('quests')}>
          <DockIcon kind="quests" active={room === 'quests'} />
          <em>Quests</em>
        </button>
        <button type="button" className={room === 'kitchen' ? 'is-on' : ''} onClick={() => goRoom('kitchen')}>
          <DockIcon kind="kitchen" active={room === 'kitchen'} />
          <em>Kitchen</em>
        </button>
        <button
          type="button"
          className={`manor-dock-hearth${room === 'home' ? ' is-on' : ''}`}
          onClick={() => goRoom('home')}
          aria-label="Hearth Manor Home"
        >
          <DockIcon kind="home" active={room === 'home'} />
        </button>
        <button type="button" className={room === 'calendar' ? 'is-on' : ''} onClick={() => goRoom('calendar')}>
          <DockIcon kind="calendar" active={room === 'calendar'} />
          <em>Clock</em>
        </button>
        <button type="button" className={room === 'parlor' ? 'is-on' : ''} onClick={() => goRoom('parlor')}>
          <span className="manor-dock-badge-wrap">
            <DockIcon kind="parlor" active={room === 'parlor'} />
            {p.badge > 0 && <b>{p.badge}</b>}
          </span>
          <em>Parlor</em>
        </button>
      </nav>

      {/* Postcards & Letters Mailbox Sheet */}
      <Sheet open={mailboxOpen} onClose={() => setMailboxOpen(false)} title="Manor Mailbox">
        <div className="stack">
          {notes.map((note) => (
            <div key={note.id} className="card">
              <div className="section-row" style={{ margin: 0 }}>
                <strong>{note.title}</strong>
                <button type="button" className="text-btn" onClick={() => api.dismissNote(note.id)}>Dismiss</button>
              </div>
              <FormattedNote body={note.body} title={note.title} />
            </div>
          ))}
          {reminders.map((rem) => (
            <div key={rem.id} className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
              <div>
                <strong>{rem.body}</strong>
                <div className="quiet" style={{ fontSize: '0.8rem' }}>{formatDue(rem.dueAt)}</div>
              </div>
              <button type="button" className="btn btn-sm btn-accent" onClick={() => api.completeReminder(rem.id)}>Done</button>
            </div>
          ))}
          <form
            className="card stack"
            onSubmit={(e) => {
              e.preventDefault()
              if (!remBody.trim()) return
              api.saveReminder({
                body: remBody.trim(),
                personId: null,
                dueAt: new Date(remDue).toISOString(),
                repeat: remRepeat,
              })
              playSealChime(false)
              setRemBody('')
              setMailboxOpen(false)
            }}
          >
            <span className="kicker">Send a Postcard Reminder</span>
            <input
              value={remBody}
              onChange={(e) => setRemBody(e.target.value)}
              placeholder="Take chicken out, pack soccer cleats…"
            />
            <input type="datetime-local" value={remDue} onChange={(e) => setRemDue(e.target.value)} />
            <select value={remRepeat} onChange={(e) => setRemRepeat(e.target.value as Repeat)}>
              <option value="none">One-time</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
            <button type="submit" className="btn btn-accent">Drop in Mailbox</button>
          </form>
        </div>
      </Sheet>

      <DinnerRouletteSheet
        open={rouletteOpen}
        onClose={() => setRouletteOpen(false)}
        targetDate={p.today}
        recipes={data.recipes}
        plannedIds={new Set(data.meals.map((m) => m.recipeId).filter((id): id is string => Boolean(id)))}
        onPlan={(recipe, date) => {
          api.planRecipe(recipe.id, date)
          setRouletteOpen(false)
        }}
      />

      <Sheet
        open={recipeMeal !== null}
        onClose={() => setRecipeMeal(null)}
        title={recipeMeal?.title ?? 'Recipe'}
      >
        {recipeMeal?.recipeId && (() => {
          const rec = data.recipes.find((r) => r.id === recipeMeal.recipeId)
          return rec ? <RecipeCard recipe={rec} /> : null
        })()}
      </Sheet>

      <Sheet
        open={assignChore !== null}
        onClose={() => setAssignChore(null)}
        title="Who is taking this quest?"
      >
        {assignChore && (
          <div className="stack">
            <PersonMultiChips
              people={people}
              value={assignChore.assigneeIds}
              onChange={(ids) => {
                api.setInstance(assignChore.id, { assigneeIds: ids })
                setAssignChore({ ...assignChore, assigneeIds: ids })
              }}
            />
            <button type="button" className="btn btn-accent" onClick={() => setAssignChore(null)}>Done</button>
          </div>
        )}
      </Sheet>
    </div>
  )
}
