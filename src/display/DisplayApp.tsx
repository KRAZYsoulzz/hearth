import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { addDays, formatChicagoHeading, formatChicagoTime, formatClock, formatDayHeading, WEEKDAY_SHORT, parseISODate } from '../dates.ts'
import { supabase } from '../lib/supabase.ts'
import { eventsOnDate } from '../schedule.ts'
import { filterHiddenEvents } from '../lib/hiddenEvents.ts'
import type { CalendarEvent } from '../types.ts'
import './display.css'
import { getDemoData } from './demoData.ts'
import { ChoreDetailOverlay, EventDetailOverlay } from './DisplayOverlays.tsx'
import { PipDisplayPanel } from './PipDisplayPanel.tsx'
import { RecipeCardView } from './RecipeCardView.tsx'
import { RecipeQR } from './RecipeQR.tsx'
import type { DisplayChore, DisplayData, DisplayEvent, DisplayRecipe } from './types.ts'

type ActiveOverlay =
  | { type: 'event'; event: DisplayEvent; date: string }
  | { type: 'chore'; chore: DisplayChore }
  | { type: 'recipe'; recipe: DisplayRecipe }
  | { type: 'all_events' }
  | { type: 'all_chores' }
  | { type: 'pip' }
  | null

export function DisplayApp() {
  const searchParams = useMemo(() => new URLSearchParams(window.location.search), [])
  const token = searchParams.get('t')
  const isDemo = searchParams.get('demo') === '1'
  const isRecipeDemo = searchParams.get('recipe') === '1'

  const [data, setData] = useState<DisplayData | null>(() => (isDemo ? getDemoData() : null))
  const [loading, setLoading] = useState(() => !isDemo && Boolean(token))
  const [isStale, setIsStale] = useState(false)
  const [lastFetched, setLastFetched] = useState<number | null>(() => (isDemo ? Date.now() : null))
  const hasGoodData = useRef(isDemo)

  // Clock state (updates every 10s, displayed each 30s)
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000)
    return () => clearInterval(timer)
  }, [])

  // User activity & Auto-rotation state
  const [currentView, setCurrentView] = useState<'overview' | 'recipe'>('overview')
  const [activeOverlay, setActiveOverlay] = useState<ActiveOverlay>(() => {
    if (searchParams.get('pip') === '1') return { type: 'pip' }
    if (isDemo && isRecipeDemo) {
      const demoData = getDemoData()
      if (demoData.recipes.length > 0) {
        return { type: 'recipe', recipe: demoData.recipes[0] }
      }
    }
    return null
  })
  const [lastInteractionTime, setLastInteractionTime] = useState<number>(0)

  const registerInteraction = useCallback(() => {
    setLastInteractionTime(Date.now())
  }, [])

  // Inactivity auto-close: while a recipe overlay (or any display modal) is open,
  // if there are no taps for 2 minutes, close it and return to the overview.
  useEffect(() => {
    if (!activeOverlay) return

    let timer: ReturnType<typeof setTimeout>

    const resetInactivity = () => {
      registerInteraction()
      clearTimeout(timer)
      timer = setTimeout(() => {
        setActiveOverlay(null)
        setCurrentView('overview')
      }, 120000)
    }

    resetInactivity()

    const events = ['pointerdown', 'touchstart', 'click'] as const
    events.forEach((evt) => {
      window.addEventListener(evt, resetInactivity, { capture: true })
    })

    return () => {
      clearTimeout(timer)
      events.forEach((evt) => {
        window.removeEventListener(evt, resetInactivity, { capture: true })
      })
    }
  }, [activeOverlay, registerInteraction])

  // Fetch / Refetch data every 5 minutes
  const fetchData = useCallback(async () => {
    if (isDemo || !token) {
      return
    }

    try {
      // Note: The kitchen display chores are fed directly from the SQL RPC `get_display_data`.
      // DisplayApp does not compute chores from instances client-side. Per architecture guidelines,
      // the RPC is left alone and no migrations are added.
      const { data: res, error } = await supabase.rpc('get_display_data', { p_token: token })
      if (error || !res) {
        if (!hasGoodData.current) {
          setData(null)
        } else {
          setIsStale(true)
        }
      } else {
        hasGoodData.current = true
        const displayData = res as DisplayData
        displayData.events = filterHiddenEvents(displayData.events)
        setData(displayData)
        setIsStale(false)
        setLastFetched(Date.now())
      }
    } catch {
      if (hasGoodData.current) {
        setIsStale(true)
      } else {
        setData(null)
      }
    } finally {
      setLoading(false)
    }
  }, [isDemo, token])

  useEffect(() => {
    void fetchData()
    const timer = setInterval(() => {
      void fetchData()
    }, 5 * 60 * 1000) // 5 minutes

    return () => clearInterval(timer)
  }, [fetchData])

  // Tonight's recipe (if any)
  const tonightMeal = useMemo(() => {
    if (!data) return null
    return data.meals.find((m) => m.meal_date === data.today) ?? null
  }, [data])

  const tonightRecipe = useMemo(() => {
    if (!data || !tonightMeal?.recipe_id) return null
    return data.recipes.find((r) => r.id === tonightMeal.recipe_id) ?? null
  }, [data, tonightMeal])

  // Auto-rotate every 45s between View A and View B, paused for 2 minutes after any tap
  useEffect(() => {
    if (!tonightRecipe) return

    const timer = setInterval(() => {
      const isPaused = Date.now() - lastInteractionTime < 120000 || activeOverlay !== null
      if (!isPaused) {
        setCurrentView((prev) => (prev === 'overview' ? 'recipe' : 'overview'))
      }
    }, 45000)

    return () => clearInterval(timer)
  }, [tonightRecipe, lastInteractionTime, activeOverlay])

  const effectiveView = tonightRecipe ? currentView : 'overview'

  // Expand events client-side for today and the next 6 days
  const { todayEvents, upcomingEvents } = useMemo(() => {
    if (!data) return { todayEvents: [], upcomingEvents: [] }

    const safeEvents = filterHiddenEvents(data.events)
    const calendarEvents: CalendarEvent[] = safeEvents.map((e) => ({
      id: e.id,
      title: e.title,
      personId: e.person_id ?? null,
      startTime: e.start_time ?? null,
      endTime: e.end_time ?? null,
      leaveTime: null,
      notes: '',
      daysOfWeek: e.days_of_week ?? [],
      eventDate: e.event_date ?? null,
      allDay: Boolean(e.all_day),
      endDate: e.end_date ?? null,
      exceptionDates: e.exception_dates ?? [],
    }))

    const tEvents: { date: string; event: DisplayEvent }[] = []
    const uEvents: { date: string; event: DisplayEvent }[] = []

    for (let i = 0; i < 7; i++) {
      const d = addDays(data.today, i)
      const matches = eventsOnDate(calendarEvents, d)
      for (const ce of matches) {
        const orig = data.events.find((e) => e.id === ce.id)
        if (orig) {
          if (i === 0) {
            tEvents.push({ date: d, event: orig })
          } else {
            uEvents.push({ date: d, event: orig })
          }
        }
      }
    }

    return { todayEvents: tEvents, upcomingEvents: uEvents }
  }, [data])

  // Mark chore done handler
  const handleMarkChoreDone = async (choreId: string) => {
    if (isDemo) {
      setData((prev) => {
        if (!prev) return prev
        return {
          ...prev,
          chores: prev.chores.map((c) => (c.id === choreId ? { ...c, status: 'done' as const } : c)),
        }
      })
      return
    }

    if (!token) return

    try {
      await supabase.rpc('display_mark_chore_done', {
        p_token: token,
        p_chore_instance_id: choreId,
      })
      await fetchData()
    } catch (err) {
      console.error('Failed to mark chore done', err)
    }
  }

  // Format clock
  const timeFormatted = formatChicagoTime(now)
  const dateFormatted = formatChicagoHeading(now)

  if (loading) {
    return (
      <div className="display-app">
        <div className="display-notice-screen">
          <div className="display-notice-icon">🏡</div>
          <h1 className="display-notice-title">Connecting to Hearth…</h1>
          <p className="display-notice-body">Preparing kitchen display</p>
        </div>
      </div>
    )
  }

  if (!data) {
    return (
      <div className="display-app">
        <div className="display-notice-screen">
          <div className="display-notice-icon">⚠️</div>
          <h1 className="display-notice-title">Display link invalid or revoked</h1>
          <p className="display-notice-body">
            This screen requires an active display link. Please generate a new display link in your Hearth settings.
          </p>
        </div>
      </div>
    )
  }

  const peopleMap = new Map(data.people.map((p) => [p.id, p]))
  const doneChoresCount = data.chores.filter((c) => c.status === 'done').length

  const allScheduleItems = [
    ...todayEvents.map((item) => ({ ...item, isToday: true })),
    ...upcomingEvents.map((item) => ({ ...item, isToday: false })),
  ]
  const visibleSchedule = allScheduleItems.slice(0, 5)
  const remainingScheduleCount = allScheduleItems.length - visibleSchedule.length

  const visibleChores = data.chores.slice(0, 5)
  const remainingChoresCount = data.chores.length - visibleChores.length

  const upcomingMeals = data.meals.slice(1, 5)
  const remainingMealsCount = Math.max(0, data.meals.length - 5)

  return (
    <div
      className="display-app"
      onPointerDown={registerInteraction}
      onTouchStart={registerInteraction}
      onClick={registerInteraction}
    >
      {/* Header with live clock */}
      <header className="display-header">
        <div className="display-header-left">
          <span className="display-household-name">{data.household.name}</span>
          <span className="display-header-date">{dateFormatted}</span>
        </div>

        <div className="display-header-badges">
          {isDemo && <span className="display-badge demo">Example data</span>}
          {isStale && (
            <span className="display-badge stale">
              Stale{lastFetched ? ` · ${Math.max(1, Math.round((now.getTime() - lastFetched) / 60000))}m ago` : ''}
            </span>
          )}
          {now.getTime() - lastInteractionTime < 120000 && tonightRecipe && (
            <span className="display-badge paused">Auto-rotate paused</span>
          )}
        </div>

        <div className="display-header-right">
          <span className="display-clock">{timeFormatted}</span>
        </div>
      </header>

      {/* Main viewport with crossfade between View A (Overview) and View B (Tonight's Recipe) */}
      <main className="display-views-viewport">
        {/* VIEW A: OVERVIEW */}
        <div
          className={`display-view-layer ${effectiveView === 'overview' ? 'is-active' : 'is-hidden'}`}
          aria-hidden={effectiveView !== 'overview'}
        >
          <div className="display-overview-grid">
            {/* Column 1: Schedule */}
            <section className="display-column-card">
              <div className="display-column-head">
                <h2 className="display-column-title">Schedule</h2>
                <span className="display-count-pill">{allScheduleItems.length} events</span>
              </div>
              <div className="display-column-list">
                {visibleSchedule.map(({ date, event, isToday }) => {
                  const person = event.person_id ? (peopleMap.get(event.person_id) ?? { id: event.person_id, name: event.person_name || 'Alexa', color: '#e07a4c', avatar: 'alexa' as const }) : null
                  const dayText = isToday ? 'Today' : WEEKDAY_SHORT[parseISODate(date).getDay()]
                  const timeText = event.all_day ? 'All day' : formatClock(event.start_time) ?? 'Anytime'

                  return (
                    <button
                      key={`${date}-${event.id}`}
                      type="button"
                      className="display-item-row display-touch-target"
                      onClick={() => setActiveOverlay({ type: 'event', event, date })}
                    >
                      <div className="display-item-left">
                        {person && <span className="display-person-dot" style={{ backgroundColor: person.color }} />}
                      </div>
                      <div className="display-item-main">
                        <div className="display-item-title">{event.title}</div>
                        <div className="display-item-sub">
                          <span>{dayText}</span>
                          <span>·</span>
                          <span>{timeText}</span>
                          {person && <span>· {person.name}</span>}
                        </div>
                      </div>
                    </button>
                  )
                })}

                {allScheduleItems.length === 0 && (
                  <div style={{ padding: '24px 8px', textAlign: 'center', color: 'var(--display-soft)' }}>
                    No events scheduled this week
                  </div>
                )}

                {remainingScheduleCount > 0 && (
                  <button
                    type="button"
                    className="display-more-btn display-touch-target"
                    onClick={() => setActiveOverlay({ type: 'all_events' })}
                  >
                    +{remainingScheduleCount} more events this week
                  </button>
                )}
              </div>
            </section>

            {/* Column 2: Today's Chores */}
            <section className="display-column-card">
              <div className="display-column-head">
                <h2 className="display-column-title">Today&apos;s Chores</h2>
                <span className="display-count-pill">{doneChoresCount} of {data.chores.length} done</span>
              </div>
              <div className="display-column-list">
                {visibleChores.map((chore) => {
                  const person = chore.assignee_id ? peopleMap.get(chore.assignee_id) : null
                  const isDone = chore.status === 'done'

                  return (
                    <button
                      key={chore.id}
                      type="button"
                      className={`display-item-row display-touch-target ${isDone ? 'is-done' : ''}`}
                      onClick={() => setActiveOverlay({ type: 'chore', chore })}
                    >
                      <div
                        className={`display-chore-status ${isDone ? 'done' : ''}`}
                        aria-hidden="true"
                      >
                        {isDone ? '✓' : ''}
                      </div>
                      <div className="display-item-main">
                        <div className="display-item-title">{chore.name}</div>
                        <div className="display-item-sub">
                          {person && (
                            <>
                              <span className="display-person-dot" style={{ backgroundColor: person.color }} />
                              <span>{person.name}</span>
                            </>
                          )}
                          {chore.duration_minutes && <span>· {chore.duration_minutes}m</span>}
                        </div>
                      </div>
                    </button>
                  )
                })}

                {data.chores.length === 0 && (
                  <div style={{ padding: '24px 8px', textAlign: 'center', color: 'var(--display-soft)' }}>
                    No chores for today! ✨
                  </div>
                )}

                {remainingChoresCount > 0 && (
                  <button
                    type="button"
                    className="display-more-btn display-touch-target"
                    onClick={() => setActiveOverlay({ type: 'all_chores' })}
                  >
                    +{remainingChoresCount} more chores
                  </button>
                )}
              </div>

              <button
                type="button"
                className="display-talk-to-pip-btn display-touch-target"
                onClick={() => setActiveOverlay({ type: 'pip' })}
                aria-label="Talk to Pip"
              >
                <span className="display-talk-to-pip-btn-icon" aria-hidden="true">
                  ✨
                </span>
                <div className="display-talk-to-pip-btn-text">
                  <span className="display-talk-to-pip-btn-title">Talk to Pip</span>
                  <span className="display-talk-to-pip-btn-sub">Ask questions, add to groceries…</span>
                </div>
              </button>
            </section>

            {/* Column 3: Dinners */}
            <section className="display-column-card">
              <div className="display-column-head">
                <h2 className="display-column-title">Dinners</h2>
                <span className="display-count-pill">7 days</span>
              </div>
              <div className="display-column-list">
                {/* Tonight's meal highlighted */}
                {tonightMeal ? (
                  <div
                    className="display-meal-tonight display-touch-target"
                    onClick={() => {
                      if (tonightRecipe) {
                        setActiveOverlay({ type: 'recipe', recipe: tonightRecipe })
                      }
                    }}
                    role="button"
                    tabIndex={0}
                    aria-label={`Tonight: ${tonightMeal.title}`}
                  >
                    <div className="display-meal-tonight-info">
                      <span className="display-meal-badge-tonight">Tonight</span>
                      <div className="display-meal-tonight-title">{tonightMeal.title}</div>
                      <div className="display-meal-tonight-meta">
                        {tonightMeal.dinner_time && formatClock(tonightMeal.dinner_time)}
                        {tonightMeal.cook_id && peopleMap.get(tonightMeal.cook_id) && (
                          <span> · Cook: {peopleMap.get(tonightMeal.cook_id)?.name}</span>
                        )}
                      </div>
                    </div>
                    {tonightRecipe && (
                      <div className="display-meal-qr-action">
                        <RecipeQR recipeId={tonightRecipe.id} size={50} />
                        <span style={{ fontSize: '12px', fontWeight: 700, color: '#c8553d' }}>Recipe</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="display-item-row" style={{ fontStyle: 'italic', color: 'var(--display-soft)' }}>
                    No dinner planned for tonight
                  </div>
                )}

                {/* Upcoming meals */}
                {upcomingMeals.map((meal) => {
                  const cook = meal.cook_id ? peopleMap.get(meal.cook_id) : null
                  const dayName = WEEKDAY_SHORT[parseISODate(meal.meal_date).getDay()]
                  const recipe = meal.recipe_id ? data.recipes.find((r) => r.id === meal.recipe_id) : null

                  return (
                    <div
                      key={meal.id}
                      className="display-meal-row display-touch-target"
                      onClick={() => {
                        if (recipe) {
                          setActiveOverlay({ type: 'recipe', recipe })
                        }
                      }}
                    >
                      <span className="display-meal-day-label">{dayName}</span>
                      <div className="display-item-main">
                        <div className="display-item-title">{meal.title}</div>
                        <div className="display-item-sub">
                          {meal.dinner_time && <span>{formatClock(meal.dinner_time)}</span>}
                          {cook && (
                            <>
                              <span className="display-person-dot" style={{ backgroundColor: cook.color }} />
                              <span>{cook.name}</span>
                            </>
                          )}
                        </div>
                      </div>
                      {recipe && (
                        <div style={{ flex: 'none' }} title="Scan for recipe">
                          <RecipeQR recipeId={recipe.id} size={38} />
                        </div>
                      )}
                    </div>
                  )
                })}

                {remainingMealsCount > 0 && (
                  <div className="display-more-tag" style={{ textAlign: 'center', padding: '6px' }}>
                    +{remainingMealsCount} more days planned
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>

        {/* VIEW B: TONIGHT'S RECIPE CARD PREVIEW (Fits 1024x600) */}
        {tonightRecipe && (
          <div
            className={`display-view-layer ${effectiveView === 'recipe' ? 'is-active' : 'is-hidden'}`}
            aria-hidden={effectiveView !== 'recipe'}
          >
            <RecipeCardView
              recipe={tonightRecipe}
              mode="preview"
              showNutrition={data.household?.show_nutrition !== false}
              onOpenFull={() => setActiveOverlay({ type: 'recipe', recipe: tonightRecipe })}
            />
          </div>
        )}
      </main>

      {/* OVERLAYS */}

      {/* Pip Assistant Fullscreen Overlay */}
      {activeOverlay?.type === 'pip' && (
        <PipDisplayPanel
          token={token}
          isDemo={isDemo}
          onClose={() => setActiveOverlay(null)}
        />
      )}

      {/* Recipe Fullscreen Overlay */}
      {activeOverlay?.type === 'recipe' && (
        <RecipeCardView
          recipe={activeOverlay.recipe}
          mode="full"
          showNutrition={data.household?.show_nutrition !== false}
          onBack={() => setActiveOverlay(null)}
        />
      )}

      {/* Event Details Overlay */}
      {activeOverlay?.type === 'event' && (
        <EventDetailOverlay
          event={activeOverlay.event}
          date={activeOverlay.date}
          people={data.people}
          onClose={() => setActiveOverlay(null)}
        />
      )}

      {/* Chore Details Overlay (with Big Mark Done Button) */}
      {activeOverlay?.type === 'chore' && (
        <ChoreDetailOverlay
          chore={activeOverlay.chore}
          people={data.people}
          onMarkDone={handleMarkChoreDone}
          onClose={() => setActiveOverlay(null)}
        />
      )}

      {/* Full Schedule Overlay */}
      {activeOverlay?.type === 'all_events' && (
        <div
          className="display-modal-backdrop"
          onClick={() => setActiveOverlay(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Full Schedule"
        >
          <div className="display-modal-card" style={{ width: '740px', maxHeight: '540px' }} onClick={(e) => e.stopPropagation()}>
            <div className="display-modal-header">
              <button
                type="button"
                className="display-back-btn display-touch-target"
                onClick={() => setActiveOverlay(null)}
                aria-label="Back"
              >
                <span className="display-back-arrow">←</span>
                <span>Back</span>
              </button>
              <span className="display-modal-kicker">7-Day Schedule</span>
            </div>
            <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', padding: '8px 0' }}>
              {allScheduleItems.map(({ date, event, isToday }) => {
                const person = event.person_id ? peopleMap.get(event.person_id) : null
                const dayText = isToday ? 'Today' : formatDayHeading(date)
                const timeText = event.all_day ? 'All day' : formatClock(event.start_time) ?? 'Anytime'
                return (
                  <button
                    key={`all-${date}-${event.id}`}
                    type="button"
                    className="display-item-row display-touch-target"
                    onClick={() => setActiveOverlay({ type: 'event', event, date })}
                  >
                    <div className="display-item-left">
                      {person && <span className="display-person-dot" style={{ backgroundColor: person.color }} />}
                    </div>
                    <div className="display-item-main">
                      <div className="display-item-title">{event.title}</div>
                      <div className="display-item-sub">
                        <span>{dayText}</span>
                        <span>·</span>
                        <span>{timeText}</span>
                        {person && <span>· {person.name}</span>}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Full Chores Overlay */}
      {activeOverlay?.type === 'all_chores' && (
        <div
          className="display-modal-backdrop"
          onClick={() => setActiveOverlay(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Today's Chores"
        >
          <div className="display-modal-card" style={{ width: '740px', maxHeight: '540px' }} onClick={(e) => e.stopPropagation()}>
            <div className="display-modal-header">
              <button
                type="button"
                className="display-back-btn display-touch-target"
                onClick={() => setActiveOverlay(null)}
                aria-label="Back"
              >
                <span className="display-back-arrow">←</span>
                <span>Back</span>
              </button>
              <span className="display-modal-kicker">Today&apos;s Chores</span>
            </div>
            <div style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '8px', padding: '8px 0' }}>
              {data.chores.map((chore) => {
                const person = chore.assignee_id ? peopleMap.get(chore.assignee_id) : null
                const isDone = chore.status === 'done'
                return (
                  <button
                    key={`all-chore-${chore.id}`}
                    type="button"
                    className={`display-item-row display-touch-target ${isDone ? 'is-done' : ''}`}
                    onClick={() => setActiveOverlay({ type: 'chore', chore })}
                  >
                    <div className={`display-chore-status ${isDone ? 'done' : ''}`} aria-hidden="true">
                      {isDone ? '✓' : ''}
                    </div>
                    <div className="display-item-main">
                      <div className="display-item-title">{chore.name}</div>
                      <div className="display-item-sub">
                        {person && (
                          <>
                            <span className="display-person-dot" style={{ backgroundColor: person.color }} />
                            <span>{person.name}</span>
                          </>
                        )}
                        {chore.duration_minutes && <span>· {chore.duration_minutes}m</span>}
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
