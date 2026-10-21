import { useEffect, useMemo, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { CottageScene } from './scene/CottageScene.tsx'
import { CarryView } from './components/CarryView.tsx'
import { ChoresView } from './components/ChoresView.tsx'
import { FamilyView } from './components/FamilyView.tsx'
import { Gate, HouseholdWait, Loading } from './components/Gate.tsx'
import { InstallButton } from './components/InstallButton.tsx'
import { InboxView } from './components/InboxView.tsx'
import { MealsView } from './components/MealsView.tsx'
import { RecipesView } from './components/RecipesView.tsx'
import { TabBar } from './components/TabBar.tsx'
import { TodayView } from './components/TodayView.tsx'
import { WeekView } from './components/WeekView.tsx'
import { addDays, greeting, saturdayOnOrBefore, todayISO, weekDates } from './dates.ts'
import { shouldRetryNotice } from './lib/supabase.ts'
import { dueReminders } from './schedule.ts'
import { HouseholdProvider, useHousehold } from './state/HouseholdContext.tsx'
import { cycleStatus, isTab, type Tab } from './types.ts'
import { PersonMark } from './components/Face.tsx'
import { OptionsSheet } from './components/OptionsSheet.tsx'
import { getCalendarSettings, isNativeCalendarSupported, syncDeviceCalendar } from './lib/calendarSync.ts'

const TITLES: Record<Tab, string> = {
  today: 'Today',
  chores: 'Chores',
  meals: 'Meals',
  recipes: 'Recipes',
  week: 'Week',
  inbox: 'Inbox',
  family: 'Us',
}

export default function App() {
  return (
    <HouseholdProvider>
      <Shell />
    </HouseholdProvider>
  )
}

function Shell() {
  const api = useHousehold()
  const today = todayISO()
  const [tab, setTab] = useState<Tab>(() => {
    const hash = window.location.hash.replace('#', '')
    if (hash.startsWith('recipes/')) return 'recipes'
    return isTab(hash) ? hash : 'today'
  })
  const [recipeIdFromHash, setRecipeIdFromHash] = useState<string | null>(() => {
    const hash = window.location.hash.replace('#', '')
    if (hash.startsWith('recipes/')) return hash.replace('recipes/', '')
    return null
  })
  const [carry, setCarry] = useState(() => window.location.hash === '#carry')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [weekStart, setWeekStart] = useState(() => saturdayOnOrBefore(today))
  const [selected, setSelected] = useState(today)
  const [cheer, setCheer] = useState(0)
  const [announce, setAnnounce] = useState('')

  useEffect(() => {
    if (!api.data || !api.ready) return
    const settings = getCalendarSettings()
    if (settings.enabled && settings.syncOnLaunch && isNativeCalendarSupported()) {
      void syncDeviceCalendar(api.data, api.saveEvent)
    }
  }, [api.data, api.ready])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('appStateChange', (state) => {
      if (state.isActive && api.data) {
        const settings = getCalendarSettings()
        if (settings.enabled && settings.syncOnLaunch) {
          void syncDeviceCalendar(api.data, api.saveEvent)
        }
      }
    })
    return () => {
      void sub.then((h) => h.remove())
    }
  }, [api.data])

  useEffect(() => {
    document.title = `Hearth · ${TITLES[tab]}`
    const onHash = () => {
      const hash = window.location.hash.replace('#', '')
      if (hash === 'carry') {
        setCarry(true)
        return
      }
      setCarry(false)
      if (hash.startsWith('recipes/')) {
        setRecipeIdFromHash(hash.replace('recipes/', ''))
        setTab('recipes')
      } else if (isTab(hash)) {
        setTab(hash)
      }
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
    }
  }, [tab])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('backButton', () => {
      if (optionsOpen) {
        setOptionsOpen(false)
        return
      }
      if (window.history.state?.sheetOpen) {
        window.history.back()
        return
      }
      if (carry) {
        setCarry(false)
        window.history.pushState(null, '', window.location.pathname)
        return
      }
      if (tab !== 'today') {
        selectTab('today')
        return
      }
      void CapApp.exitApp()
    })
    return () => {
      void sub.then((handle) => handle.remove())
    }
  }, [carry, optionsOpen, tab])

  function selectTab(next: Tab) {
    if (next === tab && !carry) return
    setCarry(false)
    setTab(next)
    const url = `${window.location.pathname}${window.location.search}#${next}`
    window.history.pushState(null, '', url)
  }

  function openCarry() {
    setCarry(true)
    const url = `${window.location.pathname}${window.location.search}#carry`
    window.history.pushState(null, '', url)
  }

  function shiftWeek(dir: -1 | 1) {
    const next = addDays(weekStart, dir * 7)
    setWeekStart(next)
    const end = addDays(next, 7)
    if (today >= next && today <= end) setSelected(today)
    else setSelected(next)
  }

  function jumpToday() {
    const now = todayISO()
    setWeekStart(saturdayOnOrBefore(now))
    setSelected(now)
  }

  function celebrate(name: string) {
    setCheer((value) => value + 1)
    setAnnounce(`${name} is done.`)
    navigator.vibrate?.(16)
  }

  const data = api.data
  const scene = useMemo(() => {
    if (!data) return null
    const sceneDate = tab === 'chores' || tab === 'meals' || tab === 'week' ? selected : today
    const flowerStart = tab === 'chores' || tab === 'meals' || tab === 'week' ? weekStart : saturdayOnOrBefore(today)
    const flowerDays = new Set(weekDates(flowerStart))
    return {
      instances: data.instances.filter((item) => item.date === sceneDate),
      mealTitle: data.meals.find((meal) => meal.date === (tab === 'meals' ? selected : today))?.title ?? null,
      doneCount: data.instances.filter((item) => flowerDays.has(item.date) && item.status === 'done').length,
      reminderCount: dueReminders(data.reminders, today).length,
    }
  }, [data, selected, tab, today, weekStart])

  if (!api.ready) return <Loading />
  if (api.needsGate) return <Gate />
  if (!data || !scene) return <HouseholdWait notice={api.notice} />

  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const badge = data.messages.filter((message) => message.status === 'new').length + scene.reminderCount
  const compact = tab === 'meals' || tab === 'recipes' || tab === 'week' || tab === 'inbox' || tab === 'family'
  const weekProps = { weekStart, selected, today, onSelect: setSelected, onShift: shiftWeek, onToday: jumpToday }

  return (
    <div className="app">
      <TabBar tab={tab} badge={badge} onChange={selectTab} />
      <div className="scroll">
        <header className="top">
          <div>
            <p className="brand">Hearth</p>
            <h1>{tab === 'today' ? greeting() : TITLES[tab]}</h1>
            <p className="sub">{data.household.name}</p>
          </div>
          <div className="top-actions">
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span className="pill">{api.mode === 'local' ? 'On this phone' : 'Synced'}</span>
              <button
                className="icon-btn"
                type="button"
                onClick={() => setOptionsOpen(true)}
                aria-label="Options and settings"
                title="Options and settings"
                style={{ width: '32px', height: '32px', fontSize: '1rem', display: 'grid', placeItems: 'center' }}
              >
                ⚙️
              </button>
            </div>
            <InstallButton />
          </div>
        </header>
        {api.notice && (
          <div className="banner">
            <span>{api.notice}</span>
            {shouldRetryNotice(api.notice) && <button className="text-btn" type="button" onClick={() => api.retrySync()}>Check again</button>}
          </div>
        )}
        {api.error && (
          <p className="banner alert" role="alert">
            {api.error}
            <button type="button" onClick={() => api.clearError()}>Dismiss</button>
          </p>
        )}
        <div className="split">
          {tab !== 'inbox' && (
            <div className="stage-col">
              <div className={`stage ${compact ? 'compact' : ''}`}>
                <CottageScene
                  people={people}
                  chores={data.chores}
                  instances={scene.instances}
                  showCharms={tab === 'today' || tab === 'chores'}
                  showTable={tab === 'today' || tab === 'meals'}
                  mealTitle={scene.mealTitle}
                  showMailbox={false}
                  reminderCount={tab === 'today' ? scene.reminderCount : 0}
                  doneCount={scene.doneCount}
                  cheer={cheer}
                  onCycle={(id) => {
                    const instance = data.instances.find((item) => item.id === id)
                    if (!instance) return
                    const next = cycleStatus(instance.status)
                    api.setInstance(id, { status: next })
                    if (next === 'done') {
                      const chore = data.chores.find((item) => item.id === instance.choreId)
                      if (chore) celebrate(chore.name)
                    }
                  }}
                />
              </div>
              <ul className="legend">
                {people.map((person) => (
                  <li key={person.id}><PersonMark person={person} size={36} bob />{person.name}</li>
                ))}
              </ul>
            </div>
          )}
          <div className="panel">
            {carry ? <CarryView onBack={() => selectTab(tab)} /> : (
              <>
                {tab === 'today' && <TodayView today={today} onOpen={selectTab} onCelebrate={celebrate} />}
                {tab === 'chores' && <ChoresView {...weekProps} onCelebrate={celebrate} />}
                {tab === 'meals' && <MealsView {...weekProps} />}
                {tab === 'recipes' && <RecipesView initialRecipeId={recipeIdFromHash} />}
                {tab === 'week' && <WeekView {...weekProps} onOpenCarry={openCarry} />}
                {tab === 'inbox' && <InboxView active />}
                {tab === 'family' && <FamilyView />}
              </>
            )}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">{announce}{api.status ? ` ${api.status}` : ''}</p>
        <OptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} />
      </div>
    </div>
  )
}
