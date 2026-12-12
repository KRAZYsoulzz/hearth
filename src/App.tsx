import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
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
import { addDays, greeting, householdDateISO, sundayOnOrBefore } from './dates.ts'
import { shouldRetryNotice } from './lib/supabase.ts'
import { dueReminders } from './schedule.ts'
import { CookingDrawer } from './components/CookingDrawer.tsx'
import { CookingProvider } from './state/CookingContext.tsx'
import { useExperience } from './state/ExperienceContext.tsx'
import { HouseholdProvider, useHousehold } from './state/HouseholdContext.tsx'
import { resolveTabHash, type MealsSubView, type NavTab, type Tab } from './types.ts'
import { ExperienceSheet, PaletteIcon } from './components/ExperiencePicker.tsx'
import { FridgeExperience } from './experiences/FridgeExperience.tsx'
import { HouseExperience } from './experiences/HouseExperience.tsx'
import { PocketExperience } from './experiences/PocketExperience.tsx'
import { SystemExperience } from './experiences/SystemExperience.tsx'
import { OptionsSheet } from './components/OptionsSheet.tsx'
import { AssistantAnnouncementModal } from './components/AssistantAnnouncementModal.tsx'
import { MealOnboardingSheet } from './components/MealOnboardingSheet.tsx'
import { HilltopBanner } from './components/HilltopBanner.tsx'
import { GearIcon, Sheet } from './components/bits.tsx'
import { HearthGlassLayer, HearthGlassLens, HearthGlassStyles } from './components/HearthGlass.tsx'
import {
  dismissAssistantAnnouncement,
  getMissingFoodProfilePeople,
  shouldShowAssistantAnnouncement,
  snoozeAssistantAnnouncement,
} from './lib/assistantAnnouncement.ts'
import { getCalendarSettings, isNativeCalendarSupported, syncDeviceCalendar } from './lib/calendarSync.ts'
import { setupNativePushListeners, thisPhoneEndpoint } from './lib/push.ts'

const TITLES: Record<Tab, string> = {
  today: 'Today',
  chores: 'Chores',
  meals: 'Meals',
  week: 'Week',
  us: 'Us',
}

export default function App() {
  return (
    <HouseholdProvider>
      <CookingProvider>
        <HearthGlassStyles />
        <Shell />
        <CookingDrawer />
      </CookingProvider>
    </HouseholdProvider>
  )
}

function Shell() {
  const api = useHousehold()
  const { experience } = useExperience()
  const householdTz = api.data?.household.timezone
  const [today, setToday] = useState(() => householdDateISO(new Date(), householdTz))
  const todayRef = useRef(today)
  const initialRoute = resolveTabHash(window.location.hash)
  const [composeReminder, setComposeReminder] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('compose') === 'reminder'
    } catch {
      return false
    }
  })
  const [tab, setTab] = useState<Tab>(composeReminder ? 'today' : initialRoute.tab)
  const [mealsSubView, setMealsSubView] = useState<MealsSubView>(initialRoute.mealsSubView ?? 'plan')
  const [recipeIdFromHash, setRecipeIdFromHash] = useState<string | null>(initialRoute.recipeId ?? null)
  const [focusMessageId, setFocusMessageId] = useState<string | null>(initialRoute.messageId ?? null)
  const [carry, setCarry] = useState(() => window.location.hash === '#carry')
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [styleOpen, setStyleOpen] = useState(false)
  const [quickAddOpen, setQuickAddOpen] = useState(false)
  const [mealOnboardOpen, setMealOnboardOpen] = useState(false)
  const [mealOnboardInitialPersonId, setMealOnboardInitialPersonId] = useState<string | null>(null)
  const [announcementClosedForSession, setAnnouncementClosedForSession] = useState(false)
  const [announcementTick, setAnnouncementTick] = useState(0)
  const [weekStart, setWeekStart] = useState(() => sundayOnOrBefore(today))
  const [selected, setSelected] = useState(today)
  const [announce, setAnnounce] = useState('')
  const [celebrateCount, setCelebrateCount] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [isDesktop, setIsDesktop] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 960px)').matches
      : false
  )
  const launchSyncedHouseholdRef = useRef<string | null>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(min-width: 960px)')
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    todayRef.current = today
  }, [today])

  useEffect(() => {
    if (!composeReminder) return
    try {
      const url = new URL(window.location.href)
      if (url.searchParams.has('compose')) {
        url.searchParams.delete('compose')
        window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash || '#today'}`)
      }
    } catch {
      // ignore
    }
  }, [composeReminder])

  const checkDayRollover = useCallback(() => {
    const nowIso = householdDateISO(new Date(), householdTz)
    if (nowIso !== todayRef.current) {
      const prevToday = todayRef.current
      todayRef.current = nowIso
      setToday(nowIso)
      setSelected((cur) => (cur === prevToday ? nowIso : cur))
      setWeekStart((cur) => (cur === sundayOnOrBefore(prevToday) ? sundayOnOrBefore(nowIso) : cur))
    }
  }, [householdTz])

  useEffect(() => {
    checkDayRollover()
  }, [checkDayRollover])

  useEffect(() => {
    const interval = window.setInterval(checkDayRollover, 60_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkDayRollover()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [checkDayRollover])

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

  const dataRef = useRef(api.data)
  const saveEventRef = useRef(api.saveEvent)
  const enablePushRef = useRef(api.enablePush)
  const reloadRef = useRef(api.reload)
  useEffect(() => {
    dataRef.current = api.data
    saveEventRef.current = api.saveEvent
    enablePushRef.current = api.enablePush
    reloadRef.current = api.reload
  }, [api.data, api.saveEvent, api.enablePush, api.reload])

  const householdId = api.data?.household.id ?? null

  useEffect(() => {
    if (!householdId || !api.ready) return
    if (launchSyncedHouseholdRef.current === householdId) return
    launchSyncedHouseholdRef.current = householdId
    const snapshot = dataRef.current
    if (!snapshot) return
    if (Capacitor.isNativePlatform()) {
      void thisPhoneEndpoint().then((ep) => {
        if (ep && ep.startsWith('capacitor://android/')) {
          const existing = snapshot.pushDevices.find((d) => d.endpoint === ep)
          if (existing?.personId) {
            void enablePushRef.current(existing.personId)
          }
        }
      })
    }
    const settings = getCalendarSettings()
    if (settings.enabled && settings.syncOnLaunch && isNativeCalendarSupported()) {
      void syncDeviceCalendar(snapshot, saveEventRef.current)
    }
  }, [householdId, api.ready])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('appStateChange', (state) => {
      if (state.isActive) {
        checkDayRollover()
        void reloadRef.current()
        if (dataRef.current) {
          const settings = getCalendarSettings()
          if (settings.enabled && settings.syncOnLaunch) {
            void syncDeviceCalendar(dataRef.current, saveEventRef.current)
          }
        }
      }
    })
    return () => {
      void sub.then((h) => h.remove())
    }
  }, [checkDayRollover])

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
      if (mealOnboardOpen) {
        setMealOnboardOpen(false)
        return
      }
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
  }, [carry, mealOnboardOpen, optionsOpen, tab])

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
    const now = householdDateISO(new Date(), householdTz)
    setWeekStart(sundayOnOrBefore(now))
    setSelected(now)
  }

  function celebrate(name: string) {
    setAnnounce(`${name} is done.`)
    navigator.vibrate?.(16)
    setCelebrateCount((c) => c + 1)
  }

  async function handleManualRefresh() {
    if (refreshing) return
    setRefreshing(true)
    const minWait = new Promise((r) => window.setTimeout(r, 450))
    try {
      if (api.mode === 'local') {
        api.retrySync()
      } else if (api.reload) {
        await Promise.all([api.reload(), minWait])
      } else {
        api.refresh()
        await minWait
      }
    } finally {
      setRefreshing(false)
    }
  }

  const data = api.data

  if (!api.ready) return <Loading />
  if (api.needsGate) return <Gate />
  if (!data) return <HouseholdWait notice={api.notice} />

  const reminderCount = dueReminders(data.reminders, today, data.household.timezone).length
  const badge = data.messages.filter((message) => message.status === 'new').length + reminderCount
  const weekProps = { weekStart, selected, today, onSelect: setSelected, onShift: shiftWeek, onToday: jumpToday }

  const worldProps = {
    today,
    weekStart,
    selected,
    tab,
    mealsSubView,
    badge,
    refreshing,
    focusMessageId,
    recipeIdFromHash,
    onSelectDay: setSelected,
    onShiftWeek: shiftWeek,
    onJumpToday: jumpToday,
    onSelectTab: selectTab,
    onOpenOptions: () => setOptionsOpen(true),
    onOpenStyle: () => setStyleOpen(true),
    onRefresh: () => void handleManualRefresh(),
    onCelebrate: celebrate,
    onFocusHandled: () => setFocusMessageId(null),
  }

  const missingFoodPeople = getMissingFoodProfilePeople(data.people)
  const announcementOpen =
    !announcementClosedForSession &&
    !optionsOpen &&
    !styleOpen &&
    !quickAddOpen &&
    !mealOnboardOpen &&
    announcementTick >= 0 &&
    shouldShowAssistantAnnouncement(data.household.id, data.people, today)

  const handleOpenProfilesFromAnnouncement = () => {
    setAnnouncementClosedForSession(true)
    setMealOnboardInitialPersonId(missingFoodPeople[0]?.id ?? null)
    setMealOnboardOpen(true)
  }

  const handleRemindTomorrow = () => {
    snoozeAssistantAnnouncement(data.household.id, today)
    setAnnouncementClosedForSession(true)
    setAnnouncementTick((n) => n + 1)
  }

  const handleDontShowAgain = () => {
    dismissAssistantAnnouncement(data.household.id)
    setAnnouncementClosedForSession(true)
    setAnnouncementTick((n) => n + 1)
  }

  const announcementOverlays = (
    <>
      <AssistantAnnouncementModal
        open={announcementOpen}
        householdName={data.household.name}
        assistantName={data.household.assistantName || 'House Pip'}
        honeyDoLabel={data.household.honeyDoLabel || 'Honey-Do List'}
        missingPeople={missingFoodPeople}
        totalPeople={data.people.length}
        onStartProfiles={handleOpenProfilesFromAnnouncement}
        onRemindTomorrow={handleRemindTomorrow}
        onDontShowAgain={handleDontShowAgain}
        onDismissSession={() => setAnnouncementClosedForSession(true)}
      />
      <MealOnboardingSheet
        open={mealOnboardOpen}
        onClose={() => setMealOnboardOpen(false)}
        initialPersonId={mealOnboardInitialPersonId}
      />
    </>
  )

  if (experience !== 'classic' && !carry) {
    return (
      <>
        {experience === 'house' && <HouseExperience {...worldProps} />}
        {experience === 'fridge' && <FridgeExperience {...worldProps} />}
        {experience === 'pocket' && <PocketExperience {...worldProps} />}
        {experience === 'system' && <SystemExperience {...worldProps} />}
        <p className="sr-only" aria-live="polite">{announce}{api.status ? ` ${api.status}` : ''}</p>
        <ExperienceSheet open={styleOpen} onClose={() => setStyleOpen(false)} />
        <OptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} />
        {announcementOverlays}
        <ConfettiRain trigger={celebrateCount} />
      </>
    )
  }

  const sortedPeople = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const syncLabel = refreshing ? 'Syncing…' : api.mode === 'local' ? 'On this device' : 'Synced'

  return (
    <div className={`app${tab === 'us' && !carry ? ' is-chat-layout' : ''}`}>
      <TabBar
        tab={tab}
        badge={badge}
        onChange={selectTab}
        onQuickAdd={() => setQuickAddOpen(true)}
        householdName={data.household.name}
        people={sortedPeople}
        onOpenFamily={() => selectTab('family')}
        syncLabel={syncLabel}
        isLocal={api.mode === 'local'}
        refreshing={refreshing}
        onRefresh={() => void handleManualRefresh()}
        onOpenStyle={() => setStyleOpen(true)}
        onOpenOptions={() => setOptionsOpen(true)}
        isCustomStyle={experience !== 'classic'}
        desktop={isDesktop}
      />
      <div className="scroll">
        <div className="desk-shell-inner">
          {!isDesktop && (
            <HilltopBanner
              householdId={data.household.id}
              bannerPhotoPath={data.household.bannerPhotoPath}
              householdName={data.household.name}
            />
          )}
          <header className="top">
            <div className="top-title-group">
              <p className="brand-line">
                <span className="brand">Hearth</span>
                {data.household.name && (
                  <>
                    <span className="brand-sep" aria-hidden="true">·</span>
                    <span className="brand-house">{data.household.name}</span>
                  </>
                )}
              </p>
              <h1>{tab === 'today' ? greeting() : TITLES[tab]}</h1>
            </div>
            <div className="top-actions">
              <div className="top-controls">
                <button
                  type="button"
                  data-glass-host
                  className={`pill sync-pill${api.mode === 'local' ? ' is-local' : ''}${refreshing ? ' is-syncing' : ''}`}
                  onClick={() => void handleManualRefresh()}
                  aria-label={refreshing ? 'Refreshing household data' : 'Refresh household data'}
                  title="Tap to refresh"
                >
                  <HearthGlassLayer variant="pill" />
                  {refreshing ? (
                    <svg className="sync-spin" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M21 12a9 9 0 1 1-2.64-6.36" />
                      <polyline points="21 3 21 9 15 9" />
                    </svg>
                  ) : (
                    <i className="sync-dot" aria-hidden="true" />
                  )}
                  <span>{refreshing ? 'Syncing…' : api.mode === 'local' ? 'On this phone' : 'Synced'}</span>
                </button>
                <button
                  data-glass-host
                  className={`header-icon-btn style-switch-btn${experience !== 'classic' ? ' is-custom' : ''}`}
                  type="button"
                  onClick={() => setStyleOpen(true)}
                  aria-label="Switch app style and layout"
                  title="Switch app style"
                >
                  <HearthGlassLayer variant="pill" />
                  <PaletteIcon size={17} />
                </button>
                <button
                  data-glass-host
                  className="header-icon-btn"
                  type="button"
                  onClick={() => setOptionsOpen(true)}
                  aria-label="Options and settings"
                  title="Options and settings"
                >
                  <HearthGlassLayer variant="pill" />
                  <GearIcon size={18} />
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
          <div key={carry ? 'carry' : `${tab}-${mealsSubView}`} className="panel panel-view">
            {carry ? <CarryView onBack={() => selectTab(tab)} onOpenOptions={() => setOptionsOpen(true)} /> : (
              <>
                {tab === 'today' && (
                  <TodayView
                    today={today}
                    onOpen={selectTab}
                    onCelebrate={celebrate}
                    initialComposeReminder={composeReminder}
                    onComposeHandled={() => setComposeReminder(false)}
                    desktopBanner={isDesktop}
                  />
                )}
                {tab === 'chores' && <ChoresView {...weekProps} onCelebrate={celebrate} />}
                {tab === 'meals' && (
                  <div className="stack">
                    <div className="meals-subview-bar">
                      <div className="seg" role="radiogroup" data-glass-host aria-label="Meals section" style={{ gridTemplateColumns: '1fr 1fr', minWidth: '220px' }}>
                        <HearthGlassLens value={mealsSubView} />
                        <button
                          type="button"
                          role="radio"
                          aria-checked={mealsSubView === 'plan'}
                          aria-pressed={mealsSubView === 'plan'}
                          onClick={() => {
                            setMealsSubView('plan')
                            window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#meals`)
                          }}
                          style={{ minHeight: '36px', padding: '0 16px', fontSize: '0.9rem' }}
                        >
                          {mealsSubView === 'plan' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
                          <span className="glass-lens-label">Plan</span>
                        </button>
                        <button
                          type="button"
                          role="radio"
                          aria-checked={mealsSubView === 'recipes'}
                          aria-pressed={mealsSubView === 'recipes'}
                          onClick={() => {
                            setMealsSubView('recipes')
                            window.history.pushState(null, '', `${window.location.pathname}${window.location.search}#recipes`)
                          }}
                          style={{ minHeight: '36px', padding: '0 16px', fontSize: '0.9rem' }}
                        >
                          {mealsSubView === 'recipes' && <span data-glass-highlight className="glass-lens-pill" aria-hidden="true" />}
                          <span className="glass-lens-label">Recipes</span>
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
                {tab === 'week' && <WeekView {...weekProps} onOpenCarry={openCarry} onOpenMeals={() => selectTab('meals', 'plan')} />}
                {tab === 'us' && (
                  <UsView
                    active
                    focusMessageId={focusMessageId}
                    onFocusHandled={() => setFocusMessageId(null)}
                    onOpenOptions={() => setOptionsOpen(true)}
                  />
                )}
              </>
            )}
          </div>
        </div>
        {api.undo && typeof document !== 'undefined' && createPortal(
          <div
            role="status"
            style={{
              position: 'fixed',
              left: '50%',
              bottom: 'calc(var(--tabbar-clear, 88px) + 12px)',
              transform: 'translateX(-50%)',
              zIndex: 90,
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              background: '#2c1e16',
              color: '#fff8ef',
              padding: '10px 16px',
              borderRadius: '999px',
              boxShadow: '0 6px 20px rgba(44, 30, 22, 0.28)',
              fontSize: '0.9rem',
              maxWidth: 'calc(100vw - 32px)',
            }}
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{api.undo.label}</span>
            <button
              type="button"
              onClick={api.undo.run}
              style={{
                background: 'none',
                border: 0,
                color: '#ffb480',
                fontWeight: 800,
                cursor: 'pointer',
                padding: '2px 4px',
                fontSize: '0.9rem',
              }}
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => api.clearUndo?.()}
              aria-label="Dismiss"
              style={{
                background: 'none',
                border: 0,
                color: 'rgba(255,248,239,0.65)',
                cursor: 'pointer',
                padding: '0 2px',
                fontSize: '1rem',
              }}
            >
              ×
            </button>
          </div>,
          document.body,
        )}
        <p className="sr-only" aria-live="polite">{announce}{api.status ? ` ${api.status}` : ''}</p>
        <Sheet open={quickAddOpen} title="Quick Add" onClose={() => setQuickAddOpen(false)}>
          <div className="lg-quick-grid">
            <button
              type="button"
              className="lg-quick-tile"
              onClick={() => {
                setQuickAddOpen(false)
                setComposeReminder(true)
                selectTab('today')
              }}
            >
              <span>🔔</span>
              <strong>Reminder</strong>
              <small>Ping the family</small>
            </button>
            <button
              type="button"
              className="lg-quick-tile"
              onClick={() => {
                setQuickAddOpen(false)
                selectTab('chores')
              }}
            >
              <span>✅</span>
              <strong>Chore</strong>
              <small>Open chore list</small>
            </button>
            <button
              type="button"
              className="lg-quick-tile"
              onClick={() => {
                setQuickAddOpen(false)
                selectTab('meals', 'plan')
              }}
            >
              <span>🍽️</span>
              <strong>Dinner</strong>
              <small>Plan or groceries</small>
            </button>
            <button
              type="button"
              className="lg-quick-tile"
              onClick={() => {
                setQuickAddOpen(false)
                selectTab('week')
              }}
            >
              <span>📅</span>
              <strong>Event</strong>
              <small>Add to week plan</small>
            </button>
          </div>
        </Sheet>
        <ExperienceSheet open={styleOpen} onClose={() => setStyleOpen(false)} />
        <OptionsSheet open={optionsOpen} onClose={() => setOptionsOpen(false)} />
        {announcementOverlays}
        <ConfettiRain trigger={celebrateCount} />
      </div>
    </div>
  )
}
