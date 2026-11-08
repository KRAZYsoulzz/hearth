import { useCallback, useEffect, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { CarryView } from './components/CarryView.tsx'
import { ChoresView } from './components/ChoresView.tsx'
import { ConfettiRain } from './components/Confetti.tsx'
import { Gate, HouseholdWait, Loading } from './components/Gate.tsx'
import { InstallButton } from './components/InstallButton.tsx'
import { MealsView } from './components/MealsView.tsx'
import { RecipesView } from './components/RecipesView.tsx'
import { TabBar } from './components/TabBar.tsx'
import { TodayView } from './components/TodayView.tsx'
import { UsView } from './components/UsView.tsx'
import { WeekView } from './components/WeekView.tsx'
import { addDays, chicagoDateISO, greeting, sundayOnOrBefore } from './dates.ts'
import { shouldRetryNotice } from './lib/supabase.ts'
import { dueReminders } from './schedule.ts'
import { HouseholdProvider, useHousehold } from './state/HouseholdContext.tsx'
import { resolveTabHash, type MealsSubView, type MessageAddressee, type NavTab, type Tab } from './types.ts'
import { OptionsSheet } from './components/OptionsSheet.tsx'
import { HilltopBanner } from './components/HilltopBanner.tsx'
import { getCalendarSettings, isNativeCalendarSupported, syncDeviceCalendar } from './lib/calendarSync.ts'
import { setupNativePushListeners, thisPhoneEndpoint } from './lib/push.ts'
import { PipTownView } from './piptown/PipTownView.tsx'
import { isPipTownHousehold } from './piptown/timeAndGate.ts'
import { shouldShowTownTab, fetchHouseholdTownBots } from './piptown/householdTown.ts'
import { isPipTownReply } from './piptown/reply.ts'
import type { PipBot } from './piptown/types.ts'

const TITLES: Record<Tab, string> = {
  today: 'Today',
  chores: 'Chores',
  meals: 'Meals',
  week: 'Week',
  us: 'Us',
  piptown: 'Town',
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
  const today = chicagoDateISO()
  const initialRoute = resolveTabHash(window.location.hash)
  const [tab, setTab] = useState<Tab>(initialRoute.tab)
  const [mealsSubView, setMealsSubView] = useState<MealsSubView>(initialRoute.mealsSubView ?? 'plan')
  const [recipeIdFromHash, setRecipeIdFromHash] = useState<string | null>(initialRoute.recipeId ?? null)
  const [focusMessageId, setFocusMessageId] = useState<string | null>(initialRoute.messageId ?? null)
  const [carry, setCarry] = useState(() => window.location.hash === '#carry')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [weekStart, setWeekStart] = useState(() => sundayOnOrBefore(today))
  const [selected, setSelected] = useState(today)
  const [announce, setAnnounce] = useState('')
  const [celebrateCount, setCelebrateCount] = useState(0)

  const handleRoute = useCallback((rawHash: string) => {
    const hash = rawHash.replace(/^#/, '')
    if (hash === 'carry') {
      setCarry(true)
      return
    }
    setCarry(false)
    const route = resolveTabHash(hash)
    setTab(route.tab)
    if (route.mealsSubView) {
      setMealsSubView(route.mealsSubView)
    }
    if (route.recipeId !== undefined) {
      setRecipeIdFromHash(route.recipeId)
    }
    setFocusMessageId(route.messageId ?? null)
    if (route.usSubView === 'family') {
      setTimeout(() => {
        document.getElementById('family')?.scrollIntoView({ behavior: 'smooth' })
      }, 50)
    }
  }, [])

  useEffect(() => {
    setupNativePushListeners((hash) => {
      const clean = hash.replace(/^#/, '')
      window.location.hash = '#' + clean
      handleRoute(clean)
    })
  }, [handleRoute])

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === 'hearth-navigate' && event.data.url) {
        try {
          const u = new URL(event.data.url, window.location.origin)
          const clean = u.hash.replace(/^#/, '')
          window.location.hash = '#' + clean
          handleRoute(clean)
        } catch {
          // ignore
        }
      }
    }
    navigator.serviceWorker.addEventListener('message', onMessage)
    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage)
    }
  }, [handleRoute])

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
      handleRoute(window.location.hash)
    }
    window.addEventListener('hashchange', onHash)
    window.addEventListener('popstate', onHash)
    return () => {
      window.removeEventListener('hashchange', onHash)
      window.removeEventListener('popstate', onHash)
    }
  }, [tab, handleRoute])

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

  function selectTab(next: NavTab, subView?: MealsSubView) {
    setFocusMessageId(null)
    if (next === 'recipes') {
      setCarry(false)
      setMealsSubView('recipes')
      setTab('meals')
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#recipes`)
      return
    }
    if (next === 'meals') {
      setCarry(false)
      if (subView) setMealsSubView(subView)
      setTab('meals')
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#meals`)
      return
    }
    if (next === 'inbox') {
      setCarry(false)
      setTab('us')
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#inbox`)
      return
    }
    if (next === 'family') {
      setCarry(false)
      setTab('us')
      window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#family`)
      setTimeout(() => {
        document.getElementById('family')?.scrollIntoView({ behavior: 'smooth' })
      }, 50)
      return
    }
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
    const now = chicagoDateISO()
    setWeekStart(sundayOnOrBefore(now))
    setSelected(now)
  }

  function celebrate(name: string) {
    setAnnounce(`${name} is done.`)
    navigator.vibrate?.(16)
    setCelebrateCount((c) => c + 1)
  }

  const data = api.data
  const householdId = data?.household.id
  const [householdTownBots, setHouseholdTownBots] = useState<PipBot[] | null>(null)

  useEffect(() => {
    if (!householdId) {
      setHouseholdTownBots(null)
      return
    }
    if (isPipTownHousehold(householdId)) {
      setHouseholdTownBots(null)
      return
    }
    let active = true
    void fetchHouseholdTownBots(householdId).then((bots) => {
      if (active) {
        setHouseholdTownBots(bots)
      }
    })
    return () => {
      active = false
    }
  }, [householdId])

  const canShowTown = shouldShowTownTab(householdId, householdTownBots)

  const currentPersonId = (() => {
    if (!data?.people?.length) return null
    const speaker = typeof localStorage !== 'undefined' ? localStorage.getItem('hearth.speaker') : null
    const person = data.people.find((p) => p.id === speaker) ?? data.people[0]
    return person?.id ?? null
  })()

  const handleSendTownReply = useCallback(async (text: string, addressee: MessageAddressee) => {
    if (!currentPersonId) {
      throw new Error('Pick who is writing.')
    }
    const err = api.sendMessage(currentPersonId, text, addressee)
    if (typeof err === 'string' && err) throw new Error(err)
  }, [api, currentPersonId])

  useEffect(() => {
    if (data && tab === 'piptown' && !canShowTown) {
      selectTab('today')
    }
  }, [data, tab, canShowTown])

  if (!api.ready) return <Loading />
  if (api.needsGate) return <Gate />
  if (!data) return <HouseholdWait notice={api.notice} />

  const reminderCount = dueReminders(data.reminders, today).length
  const badge = data.messages.filter((message) => !isPipTownReply(message.body) && message.status === 'new').length + reminderCount
  const weekProps = { weekStart, selected, today, onSelect: setSelected, onShift: shiftWeek, onToday: jumpToday }

  return (
    <div className="app">
      <TabBar tab={tab} badge={badge} onChange={selectTab} householdId={data.household.id} showTown={canShowTown} />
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
              {tab === 'meals' && (
                <div className="stack">
                  <div style={{ display: 'flex', justifyContent: 'center', margin: '0 0 10px' }}>
                    <div className="seg" role="group" aria-label="Meals section" style={{ gridTemplateColumns: '1fr 1fr', minWidth: '220px' }}>
                      <button
                        type="button"
                        aria-pressed={mealsSubView === 'plan'}
                        onClick={() => {
                          setMealsSubView('plan')
                          window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#meals`)
                        }}
                        style={{ minHeight: '36px', padding: '0 16px', fontSize: '0.9rem' }}
                      >
                        Plan
                      </button>
                      <button
                        type="button"
                        aria-pressed={mealsSubView === 'recipes'}
                        onClick={() => {
                          setMealsSubView('recipes')
                          window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#recipes`)
                        }}
                        style={{ minHeight: '36px', padding: '0 16px', fontSize: '0.9rem' }}
                      >
                        Recipes
                      </button>
                    </div>
                  </div>
                  {mealsSubView === 'plan' ? (
                    <MealsView {...weekProps} />
                  ) : (
                    <RecipesView initialRecipeId={recipeIdFromHash} />
                  )}
                </div>
              )}
              {tab === 'week' && <WeekView {...weekProps} onOpenCarry={openCarry} />}
              {tab === 'us' && <UsView active focusMessageId={focusMessageId} onFocusHandled={() => setFocusMessageId(null)} />}
              {tab === 'piptown' && canShowTown && (
                <PipTownView
                  householdBots={householdTownBots ?? undefined}
                  householdId={householdId ?? null}
                  currentPersonId={currentPersonId}
                  onSendMessage={handleSendTownReply}
                  sendMessage={api.sendMessage}
                />
              )}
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
