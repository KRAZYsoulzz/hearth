import { useEffect, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { CarryView } from './components/CarryView.tsx'
import { ChoresView } from './components/ChoresView.tsx'
import { ConfettiRain } from './components/Confetti.tsx'
import { FamilyView } from './components/FamilyView.tsx'
import { Gate, HouseholdWait, Loading } from './components/Gate.tsx'
import { InstallButton } from './components/InstallButton.tsx'
import { InboxView } from './components/InboxView.tsx'
import { MealsView } from './components/MealsView.tsx'
import { RecipesView } from './components/RecipesView.tsx'
import { TabBar } from './components/TabBar.tsx'
import { TodayView } from './components/TodayView.tsx'
import { WeekView } from './components/WeekView.tsx'
import { addDays, greeting, sundayOnOrBefore, todayISO } from './dates.ts'
import { shouldRetryNotice } from './lib/supabase.ts'
import { dueReminders } from './schedule.ts'
import { HouseholdProvider, useHousehold } from './state/HouseholdContext.tsx'
import { isTab, type Tab } from './types.ts'
import { OptionsSheet } from './components/OptionsSheet.tsx'
import { HilltopBanner } from './components/HilltopBanner.tsx'
import { getCalendarSettings, isNativeCalendarSupported, syncDeviceCalendar } from './lib/calendarSync.ts'
import { setupNativePushListeners, thisPhoneEndpoint } from './lib/push.ts'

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
  const [weekStart, setWeekStart] = useState(() => sundayOnOrBefore(today))
  const [selected, setSelected] = useState(today)
  const [announce, setAnnounce] = useState('')
  const [celebrateCount, setCelebrateCount] = useState(0)

  useEffect(() => {
    setupNativePushListeners((hash) => {
      if (isTab(hash)) selectTab(hash)
    })
  }, [])

  useEffect(() => {
    if (!api.data || !api.ready) return
    if (Capacitor.isNativePlatform()) {
      void thisPhoneEndpoint().then((ep) => {
        if (ep && ep.startsWith('capacitor://android/')) {
          const existing = api.data?.pushDevices.find((d) => d.endpoint === ep)
          if (existing?.personId) {
            void api.enablePush(existing.personId)
          }
        }
      })
    }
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
    const end = addDays(next, 6)
    if (today >= next && today <= end) setSelected(today)
    else setSelected(next)
  }

  function jumpToday() {
    const now = todayISO()
    setWeekStart(sundayOnOrBefore(now))
    setSelected(now)
  }

  function celebrate(name: string) {
    setAnnounce(`${name} is done.`)
    navigator.vibrate?.(16)
    setCelebrateCount((c) => c + 1)
  }

  const data = api.data

  if (!api.ready) return <Loading />
  if (api.needsGate) return <Gate />
  if (!data) return <HouseholdWait notice={api.notice} />

  const reminderCount = dueReminders(data.reminders, today).length
  const badge = data.messages.filter((message) => message.status === 'new').length + reminderCount
  const weekProps = { weekStart, selected, today, onSelect: setSelected, onShift: shiftWeek, onToday: jumpToday }

  return (
    <div className="app">
      <TabBar tab={tab} badge={badge} onChange={selectTab} />
      <div className="scroll">
        <HilltopBanner householdId={data.household.id} />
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
        <p className="sr-only" aria-live="polite">{announce}{api.status ? ` ${api.status}` : ''}</p>
        <OptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} />
        <ConfettiRain trigger={celebrateCount} />
      </div>
    </div>
  )
}
