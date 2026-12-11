import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { playTimerChime } from '../lib/stepTimers.ts'
import { getRecipeScale, setRecipeScale } from '../lib/storage.ts'
import { useHousehold } from './HouseholdContext.tsx'
import type { Recipe } from '../types.ts'

export type CookingMode = 'overview' | 'cook'
export type DrawerState = 'closed' | 'open' | 'minimized'
export type WakeLockStatus = 'off' | 'active' | 'fallback' | 'unsupported'

export type ActiveCookingTimer = {
  key: string
  runningLabel: string
  doneLabel: string
  total: number
  remaining: number
  running: boolean
  done: boolean
}

type CookingContextValue = {
  activeRecipe: Recipe | null
  activeRecipeId: string | null
  drawerState: DrawerState
  mode: CookingMode
  focusStep: number
  scale: number
  checkedIngredients: Set<number>
  checkedSteps: Set<number>
  timers: ActiveCookingTimer[]
  keepAwake: boolean
  wakeLockStatus: WakeLockStatus
  openRecipe: (recipeId: string, opts?: { mode?: CookingMode }) => void
  minimizeDrawer: () => void
  expandDrawer: () => void
  closeDrawer: () => void
  setMode: (mode: CookingMode) => void
  setFocusStep: (step: number | ((prev: number) => number)) => void
  setScale: (scale: number) => void
  toggleIngredient: (idx: number) => void
  toggleStep: (idx: number) => void
  clearProgress: () => void
  startOrToggleTimer: (key: string, seconds: number, runningLabel: string, doneLabel: string) => void
  toggleTimerRunning: (key: string) => void
  addTimerMinute: (key: string) => void
  resetTimer: (key: string) => void
  dismissTimer: (key: string) => void
  toggleKeepAwake: () => void
}

const CookingContext = createContext<CookingContextValue | null>(null)

type WakeLockSentinelLike = {
  released?: boolean
  release: () => Promise<void>
  addEventListener?: (event: string, listener: () => void) => void
}

export function CookingProvider({ children }: { children: ReactNode }) {
  const api = useHousehold()
  const [activeRecipeId, setActiveRecipeId] = useState<string | null>(null)
  const [drawerState, setDrawerState] = useState<DrawerState>('closed')
  const [mode, setMode] = useState<CookingMode>('overview')
  const [focusStep, setFocusStep] = useState(0)
  const [scale, setScaleState] = useState(1)
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(() => new Set())
  const [checkedSteps, setCheckedSteps] = useState<Set<number>>(() => new Set())
  const [timers, setTimers] = useState<ActiveCookingTimer[]>([])
  const [keepAwake, setKeepAwake] = useState(false)
  const [wakeLockStatus, setWakeLockStatus] = useState<WakeLockStatus>('off')

  const wakeSentinelRef = useRef<WakeLockSentinelLike | null>(null)
  const fallbackVideoRef = useRef<HTMLVideoElement | null>(null)
  const fallbackStreamRef = useRef<MediaStream | null>(null)

  const activeRecipe = useMemo(() => {
    if (!activeRecipeId || !api.data) return null
    return api.data.recipes.find((r) => r.id === activeRecipeId) ?? null
  }, [activeRecipeId, api.data])

  // If the currently open recipe was deleted, close cleanly
  useEffect(() => {
    if (activeRecipeId && api.data && !activeRecipe) {
      setDrawerState('closed')
      setActiveRecipeId(null)
      setTimers([])
      setKeepAwake(false)
    }
  }, [activeRecipeId, activeRecipe, api.data])

  const releaseWakeLocks = useCallback(() => {
    const sentinel = wakeSentinelRef.current
    wakeSentinelRef.current = null
    if (sentinel) {
      void sentinel.release().catch(() => {})
    }
    const video = fallbackVideoRef.current
    fallbackVideoRef.current = null
    if (video) {
      try {
        video.pause()
        video.srcObject = null
        video.remove()
      } catch {
        // ignore cleanup error
      }
    }
    const stream = fallbackStreamRef.current
    fallbackStreamRef.current = null
    if (stream) {
      stream.getTracks().forEach((track) => track.stop())
    }
  }, [])

  const acquireWakeLock = useCallback(async (): Promise<WakeLockStatus> => {
    releaseWakeLocks()
    if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
        }
        const sentinel = await nav.wakeLock?.request('screen')
        if (sentinel) {
          wakeSentinelRef.current = sentinel
          sentinel.addEventListener?.('release', () => {
            if (wakeSentinelRef.current === sentinel) {
              wakeSentinelRef.current = null
            }
          })
          setWakeLockStatus('active')
          return 'active'
        }
      } catch {
        // Wake Lock API rejected (e.g. iframe policy or Safari restriction) — try silent canvas video fallback
      }
    }

    // Fallback: hidden 2x2 silent canvas stream keeps mobile/desktop screens awake in browsers without Wake Lock API
    if (typeof document !== 'undefined') {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = 2
        canvas.height = 2
        const ctx = canvas.getContext('2d')
        ctx?.fillRect(0, 0, 2, 2)
        const capture = (canvas as HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }).captureStream
        if (typeof capture === 'function') {
          const stream = capture.call(canvas, 1)
          const video = document.createElement('video')
          video.muted = true
          video.playsInline = true
          video.loop = true
          video.setAttribute('aria-hidden', 'true')
          video.style.position = 'fixed'
          video.style.width = '1px'
          video.style.height = '1px'
          video.style.opacity = '0.001'
          video.style.pointerEvents = 'none'
          video.style.left = '-9999px'
          video.srcObject = stream
          document.body.appendChild(video)
          await video.play()
          fallbackStreamRef.current = stream
          fallbackVideoRef.current = video
          setWakeLockStatus('fallback')
          return 'fallback'
        }
      } catch {
        // Fallback also blocked by browser autoplay/policy
      }
    }

    setWakeLockStatus('unsupported')
    return 'unsupported'
  }, [releaseWakeLocks])

  // Re-acquire Wake Lock when returning to a visible tab while keepAwake is ON
  useEffect(() => {
    if (!keepAwake) {
      releaseWakeLocks()
      setWakeLockStatus('off')
      return
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !wakeSentinelRef.current && !fallbackVideoRef.current) {
        void acquireWakeLock()
      }
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [keepAwake, acquireWakeLock, releaseWakeLocks])

  useEffect(() => () => releaseWakeLocks(), [releaseWakeLocks])

  const toggleKeepAwake = useCallback(() => {
    navigator.vibrate?.(8)
    if (keepAwake) {
      setKeepAwake(false)
      releaseWakeLocks()
      setWakeLockStatus('off')
    } else {
      setKeepAwake(true)
      // Request directly inside the user-gesture click handler so browser permissions succeed
      void acquireWakeLock()
    }
  }, [keepAwake, acquireWakeLock, releaseWakeLocks])

  // Live countdown ticker for all active timers (continues running even while drawer is minimized!)
  const hasRunningTimers = timers.some((t) => t.running && !t.done)
  useEffect(() => {
    if (!hasRunningTimers) return
    const id = window.setInterval(() => {
      let chimed = false
      setTimers((prev) =>
        prev.map((curr) => {
          if (!curr.running || curr.done) return curr
          const next = curr.remaining - 1
          if (next <= 0) {
            if (!chimed) {
              chimed = true
              playTimerChime()
              navigator.vibrate?.([140, 80, 140])
            }
            return { ...curr, remaining: 0, running: false, done: true }
          }
          return { ...curr, remaining: next }
        }),
      )
    }, 1000)
    return () => window.clearInterval(id)
  }, [hasRunningTimers])

  const openRecipe = useCallback((recipeId: string, opts?: { mode?: CookingMode }) => {
    if (recipeId === activeRecipeId && drawerState !== 'closed') {
      if (opts?.mode) setMode(opts.mode)
      setDrawerState('open')
      return
    }
    const saved = getRecipeScale(recipeId)?.scale ?? 1
    setActiveRecipeId(recipeId)
    setMode(opts?.mode ?? 'overview')
    setFocusStep(0)
    setScaleState(saved)
    setCheckedIngredients(new Set())
    setCheckedSteps(new Set())
    setTimers([])
    setDrawerState('open')
  }, [activeRecipeId, drawerState])

  const minimizeDrawer = useCallback(() => {
    setDrawerState((curr) => (curr === 'open' ? 'minimized' : curr))
  }, [])

  const expandDrawer = useCallback(() => {
    setDrawerState((curr) => (curr === 'minimized' ? 'open' : curr))
  }, [])

  const closeDrawer = useCallback(() => {
    setDrawerState('closed')
    setActiveRecipeId(null)
    setTimers([])
    setCheckedIngredients(new Set())
    setCheckedSteps(new Set())
    setFocusStep(0)
    setMode('overview')
    setKeepAwake(false)
    releaseWakeLocks()
    setWakeLockStatus('off')
  }, [releaseWakeLocks])

  const setScale = useCallback((nextScale: number) => {
    setScaleState(nextScale)
    if (activeRecipeId) {
      setRecipeScale(activeRecipeId, nextScale)
    }
  }, [activeRecipeId])

  const toggleIngredient = useCallback((idx: number) => {
    navigator.vibrate?.(8)
    setCheckedIngredients((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }, [])

  const toggleStep = useCallback((idx: number) => {
    navigator.vibrate?.(8)
    setCheckedSteps((prev) => {
      const next = new Set(prev)
      if (next.has(idx)) next.delete(idx)
      else next.add(idx)
      return next
    })
  }, [])

  const clearProgress = useCallback(() => {
    setCheckedIngredients(new Set())
    setCheckedSteps(new Set())
  }, [])

  const startOrToggleTimer = useCallback((key: string, seconds: number, runningLabel: string, doneLabel: string) => {
    navigator.vibrate?.(10)
    setTimers((prev) => {
      const existing = prev.find((t) => t.key === key)
      if (existing) {
        if (existing.done) {
          return prev.map((t) =>
            t.key === key
              ? { ...t, total: seconds, remaining: seconds, running: true, done: false, runningLabel, doneLabel }
              : t,
          )
        }
        return prev.map((t) => (t.key === key ? { ...t, running: !t.running } : t))
      }
      return [...prev, { key, runningLabel, doneLabel, total: seconds, remaining: seconds, running: true, done: false }]
    })
  }, [])

  const toggleTimerRunning = useCallback((key: string) => {
    setTimers((prev) => prev.map((t) => (t.key === key ? { ...t, running: !t.running } : t)))
  }, [])

  const addTimerMinute = useCallback((key: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.key === key ? { ...t, remaining: t.remaining + 60, total: t.total + 60, done: false } : t,
      ),
    )
  }, [])

  const resetTimer = useCallback((key: string) => {
    setTimers((prev) =>
      prev.map((t) =>
        t.key === key ? { ...t, remaining: t.total, running: false, done: false } : t,
      ),
    )
  }, [])

  const dismissTimer = useCallback((key: string) => {
    setTimers((prev) => prev.filter((t) => t.key !== key))
  }, [])

  const value = useMemo<CookingContextValue>(
    () => ({
      activeRecipe,
      activeRecipeId,
      drawerState,
      mode,
      focusStep,
      scale,
      checkedIngredients,
      checkedSteps,
      timers,
      keepAwake,
      wakeLockStatus,
      openRecipe,
      minimizeDrawer,
      expandDrawer,
      closeDrawer,
      setMode,
      setFocusStep,
      setScale,
      toggleIngredient,
      toggleStep,
      clearProgress,
      startOrToggleTimer,
      toggleTimerRunning,
      addTimerMinute,
      resetTimer,
      dismissTimer,
      toggleKeepAwake,
    }),
    [
      activeRecipe,
      activeRecipeId,
      drawerState,
      mode,
      focusStep,
      scale,
      checkedIngredients,
      checkedSteps,
      timers,
      keepAwake,
      wakeLockStatus,
      openRecipe,
      minimizeDrawer,
      expandDrawer,
      closeDrawer,
      setScale,
      toggleIngredient,
      toggleStep,
      clearProgress,
      startOrToggleTimer,
      toggleTimerRunning,
      addTimerMinute,
      resetTimer,
      dismissTimer,
      toggleKeepAwake,
    ],
  )

  return <CookingContext.Provider value={value}>{children}</CookingContext.Provider>
}

export function useCooking(): CookingContextValue {
  const ctx = useContext(CookingContext)
  if (!ctx) throw new Error('useCooking must be used inside CookingProvider')
  return ctx
}

export function useOptionalCooking(): CookingContextValue | null {
  return useContext(CookingContext)
}
