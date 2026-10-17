import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  addChore,
  addGrocery,
  addInstance,
  addPerson,
  clearDoneGroceries,
  completeReminder,
  dismissNote,
  markPipSeen,
  planWeek,
  removeChore,
  removeEvent,
  removeGrocery,
  removeInstance,
  removeMeal,
  removePerson,
  removeReminder,
  renameHousehold,
  reopenReminder,
  saveEvent,
  saveMeal,
  saveReminder,
  sendMessage,
  setInstance,
  setMessageStatus,
  toggleGrocery,
  updateChore,
  updatePerson,
  type EventInput,
  type MealInput,
  type ReminderInput,
  type Result,
} from '../lib/mutate.ts'
import { resetLocal, saveLocal } from '../lib/storage.ts'
import { applyChange, beginBoot, fetchAll, friendly, isCurrentBoot, shouldRetryNotice, subscribe, supabase, type Boot } from '../lib/supabase.ts'
import type { AvatarId, Data, MessageStatus, Status } from '../types.ts'

type State = {
  ready: boolean
  mode: 'local' | 'supabase'
  needsGate: boolean
  notice: string | null
  error: string | null
  data: Data | null
}

type Api = State & {
  status: string | null
  setStatus: (value: string | null) => void
  clearError: () => void
  retrySync: () => void
  createHousehold: (name: string, passcode: string) => Promise<void>
  joinHousehold: (passcode: string) => Promise<void>
  renameHousehold: (name: string) => void
  restoreLocal: () => void
  addPerson: (input: { name: string; color: string; avatar: AvatarId }) => void
  updatePerson: (id: string, patch: Partial<{ name: string; color: string; avatar: AvatarId }>) => void
  removePerson: (id: string) => void
  addChore: (input: { name: string; timesPerWeek: number; durationMinutes: number }) => void
  updateChore: (id: string, input: { name: string; timesPerWeek: number; durationMinutes: number }) => void
  removeChore: (id: string) => void
  addInstance: (choreId: string, date: string) => void
  setInstance: (id: string, patch: { assigneeId?: string | null; status?: Status }) => void
  removeInstance: (id: string) => void
  planWeek: (weekStart: string) => void
  saveMeal: (input: MealInput) => void
  removeMeal: (id: string) => void
  addGrocery: (name: string) => void
  toggleGrocery: (id: string) => void
  removeGrocery: (id: string) => void
  clearDoneGroceries: () => void
  saveEvent: (input: EventInput) => void
  removeEvent: (id: string) => void
  sendMessage: (personId: string, text: string) => void
  setMessageStatus: (id: string, status: MessageStatus) => void
  markPipSeen: () => void
  dismissNote: (id: string) => void
  saveReminder: (input: ReminderInput) => void
  completeReminder: (id: string) => void
  reopenReminder: (id: string) => void
  removeReminder: (id: string) => void
}

const HouseholdContext = createContext<Api | null>(null)

const initial: State = { ready: false, mode: 'local', needsGate: false, notice: null, error: null, data: null }

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initial)
  const [status, setStatus] = useState<string | null>(null)
  const dataRef = useRef<Data | null>(null)
  const modeRef = useRef<'local' | 'supabase'>('local')
  const queue = useRef(Promise.resolve())

  const applyBoot = useCallback((result: Boot) => {
    if (result.mode === 'local') {
      dataRef.current = result.data
      modeRef.current = 'local'
      setState({ ready: true, mode: 'local', needsGate: false, notice: result.notice, data: result.data, error: null })
      return
    }
    modeRef.current = 'supabase'
    if (result.needsGate) {
      dataRef.current = null
      setState({ ready: true, mode: 'supabase', needsGate: true, notice: null, data: null, error: null })
      return
    }
    dataRef.current = result.data
    setState({ ready: true, mode: 'supabase', needsGate: false, notice: null, data: result.data, error: null })
  }, [])

  const refresh = useCallback((force: boolean) => {
    const boot = beginBoot(force)
    void boot.promise.then((result) => {
      if (isCurrentBoot(boot.ticket)) applyBoot(result)
    })
  }, [applyBoot])

  useEffect(() => {
    refresh(false)
  }, [refresh])

  useEffect(() => {
    if (!state.ready || state.mode !== 'local' || !state.notice || !shouldRetryNotice(state.notice)) return
    let stopped = false
    const kick = () => {
      if (!stopped) refresh(true)
    }
    const soon = window.setTimeout(kick, 4000)
    const later = window.setInterval(kick, 20000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') kick()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      window.clearTimeout(soon)
      window.clearInterval(later)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh, state.mode, state.notice, state.ready])

  const reload = useCallback(async (householdId: string) => {
    const fresh = await fetchAll(householdId)
    dataRef.current = fresh
    setState((current) => ({ ...current, data: fresh, needsGate: false, mode: 'supabase', ready: true, error: null }))
  }, [])

  useEffect(() => {
    if (state.mode !== 'supabase' || !state.data) return
    const id = state.data.household.id
    return subscribe(id, () => {
      void reload(id).catch((error: unknown) => {
        setState((current) => ({ ...current, error: friendly(error) }))
      })
    })
  }, [state.mode, state.data?.household.id, reload])

  const commit = useCallback((mutator: (data: Data) => Result) => {
    const current = dataRef.current
    if (!current) return
    const result = mutator(current)
    if (result.error) {
      setState((prev) => ({ ...prev, error: result.error ?? 'Something went sideways.' }))
      return
    }
    if (result.changes.length === 0 && result.data === current) return
    dataRef.current = result.data
    setState((prev) => ({ ...prev, data: result.data, error: null }))
    if (modeRef.current === 'local') {
      saveLocal(result.data)
      return
    }
    const hid = result.data.household.id
    const changes = result.changes
    queue.current = queue.current.then(async () => {
      try {
        for (const change of changes) await applyChange(change, hid)
      } catch (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        try {
          const fresh = await fetchAll(hid)
          dataRef.current = fresh
          setState((prev) => ({ ...prev, data: fresh }))
        } catch {
          /* keep the optimistic copy */
        }
      }
    })
  }, [])

  const api = useMemo<Api>(() => ({
    ...state,
    status,
    setStatus,
    clearError: () => setState((prev) => ({ ...prev, error: null })),
    retrySync: () => {
      setState((prev) => ({ ...prev, ready: false, error: null }))
      refresh(true)
    },
    createHousehold: async (name, passcode) => {
      const { data, error } = await supabase.rpc('create_household', { p_name: name.trim(), p_passcode: passcode })
      if (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        return
      }
      const fresh = await fetchAll(String(data))
      dataRef.current = fresh
      modeRef.current = 'supabase'
      setState({ ready: true, mode: 'supabase', needsGate: false, notice: null, data: fresh, error: null })
    },
    joinHousehold: async (passcode) => {
      const { data, error } = await supabase.rpc('join_household', { p_passcode: passcode })
      if (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        return
      }
      const row = Array.isArray(data) ? data[0] as { id?: string } | undefined : data as { id?: string } | null
      if (!row?.id) {
        setState((prev) => ({ ...prev, error: 'That passcode did not open a hearth.' }))
        return
      }
      const fresh = await fetchAll(row.id)
      dataRef.current = fresh
      modeRef.current = 'supabase'
      setState({ ready: true, mode: 'supabase', needsGate: false, notice: null, data: fresh, error: null })
    },
    renameHousehold: (name) => commit((data) => renameHousehold(data, name)),
    restoreLocal: () => {
      const data = resetLocal()
      dataRef.current = data
      modeRef.current = 'local'
      setState({ ready: true, mode: 'local', needsGate: false, notice: 'Starter week restored on this phone.', data, error: null })
    },
    addPerson: (input) => commit((data) => addPerson(data, input)),
    updatePerson: (id, patch) => commit((data) => updatePerson(data, id, patch)),
    removePerson: (id) => commit((data) => removePerson(data, id)),
    addChore: (input) => commit((data) => addChore(data, input)),
    updateChore: (id, input) => commit((data) => updateChore(data, id, input)),
    removeChore: (id) => commit((data) => removeChore(data, id)),
    addInstance: (choreId, date) => commit((data) => addInstance(data, choreId, date)),
    setInstance: (id, patch) => commit((data) => setInstance(data, id, patch)),
    removeInstance: (id) => commit((data) => removeInstance(data, id)),
    planWeek: (weekStart) => commit((data) => planWeek(data, weekStart)),
    saveMeal: (input) => commit((data) => saveMeal(data, input)),
    removeMeal: (id) => commit((data) => removeMeal(data, id)),
    addGrocery: (name) => commit((data) => addGrocery(data, name)),
    toggleGrocery: (id) => commit((data) => toggleGrocery(data, id)),
    removeGrocery: (id) => commit((data) => removeGrocery(data, id)),
    clearDoneGroceries: () => commit((data) => clearDoneGroceries(data)),
    saveEvent: (input) => commit((data) => saveEvent(data, input)),
    removeEvent: (id) => commit((data) => removeEvent(data, id)),
    sendMessage: (personId, text) => commit((data) => sendMessage(data, personId, text)),
    setMessageStatus: (id, next) => commit((data) => setMessageStatus(data, id, next)),
    markPipSeen: () => commit((data) => markPipSeen(data)),
    dismissNote: (id) => commit((data) => dismissNote(data, id)),
    saveReminder: (input) => commit((data) => saveReminder(data, input)),
    completeReminder: (id) => commit((data) => completeReminder(data, id)),
    reopenReminder: (id) => commit((data) => reopenReminder(data, id)),
    removeReminder: (id) => commit((data) => removeReminder(data, id)),
  }), [commit, refresh, state, status])

  return <HouseholdContext.Provider value={api}>{children}</HouseholdContext.Provider>
}

export function useHousehold(): Api {
  const value = useContext(HouseholdContext)
  if (!value) throw new Error('useHousehold must be used inside HouseholdProvider')
  return value
}
