import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { addDays, householdDateISO, sundayOnOrBefore } from '../dates.ts'
import { choreDays } from '../lib/choreDays.ts'
import { choreSlots, missingWeekChores } from '../lib/dueChores.ts'
import {
  addChore,
  addGrocery,
  addHoneyDoDetail,
  addHoneyDoItem,
  addInstance,
  addPerson,
  appendAssistantReply,
  clearDoneHoneyDoItems,
  createCalendarFeed,
  clearDoneGroceries,
  completeReminder,
  dismissNote,
  fillDailyChores,
  markPipSeen,
  moveInstanceToDate,
  planWeek,
  removeChore,
  addIngredientsToGroceries,
  removeEvent,
  removeGrocery,
  removeHoneyDoDetail,
  removeHoneyDoItem,
  removeInstance,
  removeMeal,
  removePerson,
  removePushDevice,
  removeRecipe,
  removeReminder,
  renameHousehold,
  updateHouseholdSettings,
  reopenReminder,
  restoreEventDate,
  revokeCalendarFeed,
  saveEvent,
  saveNotifyPrefs,
  savePushDevice,
  saveMeal,
  planRecipe,
  saveRecipe,
  saveReminder,
  skipEventDate,
  syncPersonEvents,
  sendMessage,
  setInstance,
  setMessageStatus,
  toggleGrocery,
  toggleHoneyDoItem,
  updateCalendarFeed,
  updateChore,
  updateGrocery,
  updateHoneyDoNotes,
  updatePerson,
  type EventInput,
  type HoneyDoDetailInput,
  type HouseholdSettingsPatch,
  type MealInput,
  type RecipeInput,
  type ReminderInput,
  type Result,
  type Change,
} from '../lib/mutate.ts'
import { subscribeThisPhone, thisPhoneEndpoint, unsubscribeThisPhone } from '../lib/push.ts'
import { clearStoredHousehold, resetLocal, saveLocal } from '../lib/storage.ts'
import { applyChange, beginBoot, fetchAll, friendly, isCurrentBoot, isUniqueConflict, NOTICES, onSchemaChange, schemaGeneration, shouldRetryNotice, subscribe, supabase, uploadChatPhoto, uploadHouseholdAvatar, uploadHouseholdBanner, uploadRecipePhoto, type Boot } from '../lib/supabase.ts'
import type { AvatarId, CalendarFeed, Chore, Data, FoodProfile, MessageAddressee, MessageStatus, NotifyPrefs, ShareScope, Status } from '../types.ts'

type State = {
  ready: boolean
  mode: 'local' | 'supabase'
  needsGate: boolean
  notice: string | null
  error: string | null
  data: Data | null
}

export type UndoItem = { label: string; run: () => void }

export type Api = State & {
  status: string | null
  setStatus: (value: string | null) => void
  undo?: UndoItem | null
  clearUndo?: () => void
  clearError: () => void
  retrySync: () => void
  refresh: (force?: boolean) => void
  reload: () => Promise<void>
  createHousehold: (name: string, passcode: string) => Promise<void>
  joinHousehold: (passcode: string) => Promise<void>
  leaveHousehold?: () => Promise<void>
  deleteHousehold?: () => Promise<string | null>
  renameHousehold: (name: string) => void
  updateHouseholdSettings: (patch: HouseholdSettingsPatch) => void
  restoreLocal: () => void
  addPerson: (input: { name: string; color: string; avatar: AvatarId }) => void
  updatePerson: (id: string, patch: Partial<{ name: string; color: string; avatar: AvatarId; avatarPhotoPath: string | null; foodProfile: FoodProfile | null }>) => void
  uploadPersonAvatar?: (personId: string, file: File) => Promise<string>
  uploadBannerPhoto?: (file: File) => Promise<string>
  uploadChatPhoto?: (file: File) => Promise<string>
  removePerson: (id: string) => void
  addChore: (input: { name: string; timesPerWeek?: number; durationMinutes: number; daysOfWeek?: number[] | null; assigneeIds?: string[] }) => void
  updateChore: (id: string, input: { name: string; timesPerWeek?: number; durationMinutes: number; daysOfWeek?: number[] | null; assigneeIds?: string[] }) => void
  removeChore: (id: string) => void
  addInstance: (choreId: string, date: string, assigneeIds?: string[]) => void
  setInstance: (id: string, patch: { assigneeId?: string | null; assigneeIds?: string[]; status?: Status }) => void
  removeInstance: (id: string) => void
  moveInstanceToDate?: (id: string, date: string) => void
  planWeek: (weekStart: string, today?: string) => void
  saveMeal: (input: MealInput) => void
  removeMeal: (id: string) => void
  addGrocery: (name: string) => void
  toggleGrocery: (id: string) => void
  updateGrocery?: (id: string, name: string) => void
  removeGrocery: (id: string) => void
  clearDoneGroceries: () => void
  addHoneyDoItem: (title: string, createdBy?: string | null) => void
  toggleHoneyDoItem: (id: string) => void
  clearDoneHoneyDoItems: () => void
  updateHoneyDoNotes: (id: string, notes: string) => void
  addHoneyDoDetail: (input: HoneyDoDetailInput) => void
  removeHoneyDoItem: (id: string) => void
  removeHoneyDoDetail: (id: string) => void
  saveEvent: (input: EventInput) => string | undefined
  skipEventDate: (id: string, date: string) => void
  restoreEventDate: (id: string, date: string) => void
  syncPersonEvents: (personId: string, shareScope: ShareScope, sharedWithHouseholdId: string | null, sharedWithHouseholdIds?: string[]) => void
  removeEvent: (id: string) => void
  deleteEventRemote: (id: string) => Promise<{ ok: boolean; error?: string }>
  removeEventAsync: (id: string) => Promise<{ ok: boolean; error?: string }>
  saveRecipe: (input: RecipeInput) => string | undefined
  planRecipe: (recipeId: string, date: string) => string | undefined
  removeRecipe: (id: string) => void
  addIngredientsToGroceries: (recipeId: string, scale?: number, selectedIndices?: number[]) => void
  uploadRecipePhoto: (recipeId: string, file: File) => Promise<string>
  sendMessage: (personId: string, text: string, addressee?: MessageAddressee, photoPath?: string | null) => string | undefined
  appendAssistantReply?: (body: string, handledMessageId?: string | null, authorLabel?: string) => string | undefined
  setMessageStatus: (id: string, status: MessageStatus) => void
  markPipSeen: () => void
  dismissNote: (id: string) => void
  saveReminder: (input: ReminderInput) => void
  completeReminder: (id: string) => void
  reopenReminder: (id: string) => void
  removeReminder: (id: string) => void
  saveNotifyPrefs: (personId: string, notify: NotifyPrefs) => void
  enablePush: (personId: string) => Promise<string | undefined>
  disablePush: () => Promise<void>
  createCalendarFeed: (personId: string | null) => void
  updateCalendarFeed: (id: string, flags: Pick<CalendarFeed, 'includeEvents' | 'includeChores' | 'includeMeals'>) => void
  revokeCalendarFeed: (id: string) => void
}

export const HouseholdContext = createContext<Api | null>(null)

const initial: State = { ready: false, mode: 'local', needsGate: false, notice: null, error: null, data: null }

const DAILY_FILLED_KEY = 'hearth.dailyFilled'

function getDailyFilled(): Set<string> {
  try {
    if (typeof localStorage === 'undefined') return new Set()
    const raw = localStorage.getItem(DAILY_FILLED_KEY)
    if (!raw) return new Set()
    const parsed = JSON.parse(raw)
    return new Set(Array.isArray(parsed) ? parsed : [])
  } catch {
    return new Set()
  }
}

function recordDailyFilled(keys: string[], minWeekStart?: string): void {
  try {
    if (typeof localStorage === 'undefined') return
    const set = getDailyFilled()
    for (const key of keys) set.add(key)
    const pruned = minWeekStart
      ? [...set].filter((key) => {
          const weekPart = key.split(':')[1]
          return !weekPart || weekPart >= minWeekStart
        })
      : [...set]
    localStorage.setItem(DAILY_FILLED_KEY, JSON.stringify(pruned))
  } catch {
    // ignore
  }
}

function choreDaysKey(chore: Chore, weekStart: string, index?: number): string {
  const slots = choreSlots(chore, index ?? chore.sortOrder ?? 0)
  const sig = slots.length > 0 ? slots.join(',') : 'none'
  return `${chore.id}:${weekStart}:${sig}`
}

export function HouseholdProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(initial)
  const [status, setStatus] = useState<string | null>(null)
  const [undo, setUndo] = useState<UndoItem | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const dataRef = useRef<Data | null>(null)
  const modeRef = useRef<'local' | 'supabase'>('local')
  const queue = useRef(Promise.resolve())
  const pendingWritesRef = useRef(0)
  const lastLocalWriteAtRef = useRef(0)

  const showUndo = useCallback((label: string, run: () => void) => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
    setUndo({
      label,
      run: () => {
        if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
        undoTimerRef.current = null
        setUndo(null)
        run()
      },
    })
    undoTimerRef.current = window.setTimeout(() => {
      undoTimerRef.current = null
      setUndo(null)
    }, 6000)
  }, [])

  const clearUndo = useCallback(() => {
    if (undoTimerRef.current) window.clearTimeout(undoTimerRef.current)
    undoTimerRef.current = null
    setUndo(null)
  }, [])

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
    if (!result.data) {
      dataRef.current = null
      setState({ ready: true, mode: 'supabase', needsGate: false, notice: result.notice, data: null, error: null })
      return
    }
    clearStoredHousehold()
    dataRef.current = result.data
    setState({ ready: true, mode: 'supabase', needsGate: false, notice: null, data: result.data, error: null })
  }, [])

  const refresh = useCallback((force: boolean) => {
    const boot = beginBoot(force)
    void boot.promise.then((result) => {
      if (isCurrentBoot(boot.ticket)) applyBoot(result)
    })
  }, [applyBoot])

  const [generation, setGeneration] = useState(schemaGeneration)

  useEffect(() => onSchemaChange(() => setGeneration(schemaGeneration())), [])

  useEffect(() => {
    refresh(false)
  }, [refresh])

  useEffect(() => {
    const waiting = state.mode === 'supabase' && !state.needsGate && !state.data
    const localRetry = state.mode === 'local' && Boolean(state.notice && shouldRetryNotice(state.notice))
    if (!state.ready || (!waiting && !localRetry)) return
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
  }, [refresh, state.mode, state.notice, state.ready, state.needsGate, state.data])

  const reload = useCallback(async (householdId: string) => {
    const fresh = await fetchAll(householdId)
    clearStoredHousehold()
    dataRef.current = fresh
    setState((current) => ({ ...current, data: fresh, needsGate: false, mode: 'supabase', ready: true, error: null }))
  }, [])

  useEffect(() => {
    if (state.mode !== 'supabase' || !state.data) return
    const id = state.data.household.id
    const safeReload = () => {
      void reload(id).catch((error: unknown) => {
        setState((current) => ({ ...current, error: friendly(error) }))
      })
    }
    const unsub = subscribe(id, () => {
      // Skip redundant full reload caused by our own optimistic writes echoing back
      if (pendingWritesRef.current > 0 || Date.now() - lastLocalWriteAtRef.current < 1200) {
        return
      }
      safeReload()
    })
    const onVisible = () => {
      if (document.visibilityState === 'visible') safeReload()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      unsub()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [state.mode, state.data?.household.id, reload, generation])

  const commit = useCallback((mutator: (data: Data) => Result): string | undefined => {
    const current = dataRef.current
    if (!current) return
    const result = mutator(current)
    if (result.error) {
      setState((prev) => ({ ...prev, error: result.error ?? 'Something went sideways.' }))
      return result.error
    }
    if (result.changes.length === 0 && result.data === current) return undefined
    dataRef.current = result.data
    setState((prev) => ({ ...prev, data: result.data, error: null }))
    if (modeRef.current === 'local') {
      saveLocal(result.data)
      return
    }
    const hid = result.data.household.id
    const changes = result.changes
    pendingWritesRef.current += 1
    queue.current = queue.current.then(async () => {
      try {
        for (const change of changes) await applyChange(change, hid)
        lastLocalWriteAtRef.current = Date.now()
      } catch (error) {
        if (isUniqueConflict(error)) {
          return
        }
        setState((prev) => ({ ...prev, error: friendly(error) }))
        try {
          const fresh = await fetchAll(hid)
          clearStoredHousehold()
          dataRef.current = fresh
          setState((prev) => ({ ...prev, data: fresh }))
        } catch {
          /* keep the optimistic copy */
        }
      } finally {
        pendingWritesRef.current = Math.max(0, pendingWritesRef.current - 1)
      }
    })
  }, [])

  useEffect(() => {
    if (!state.data) return
    const today = householdDateISO(new Date(), state.data.household.timezone)
    const weekStart = sundayOnOrBefore(today)
    const filled = getDailyFilled()
    const choreIdx = (c: Chore) => state.data?.chores.indexOf(c) ?? c.sortOrder
    const targetChores = state.data.chores.filter((c) => choreDays(c) !== null)
    const toFill = targetChores.filter((c) => !filled.has(choreDaysKey(c, weekStart, choreIdx(c))))

    const missing = missingWeekChores(state.data, weekStart)
    const toTopUp = missing.filter((c) => !filled.has(choreDaysKey(c, weekStart, choreIdx(c))))

    if (toFill.length === 0 && toTopUp.length === 0) return

    const toFillIds = toFill.map((c) => c.id)
    const keysToRecord = [
      ...toFill.map((c) => choreDaysKey(c, weekStart, choreIdx(c))),
      ...toTopUp.map((c) => choreDaysKey(c, weekStart, choreIdx(c))),
    ]
    recordDailyFilled(keysToRecord, addDays(weekStart, -14))

    commit((data) => {
      let current = data
      const changes: Change[] = []

      if (toFillIds.length > 0) {
        const fillResult = fillDailyChores(current, weekStart, today, toFillIds)
        current = fillResult.data
        changes.push(...fillResult.changes)
      }

      if (toTopUp.length > 0) {
        const planResult = planWeek(current, weekStart, today)
        current = planResult.data
        changes.push(...planResult.changes)
      }

      if (changes.length === 0) {
        return { data, changes: [] }
      }
      return { data: current, changes }
    })
  }, [state.data, commit])

  const adoptHousehold = useCallback(async (householdId: string) => {
    clearStoredHousehold()
    try {
      const fresh = await fetchAll(householdId)
      clearStoredHousehold()
      dataRef.current = fresh
      modeRef.current = 'supabase'
      setState({ ready: true, mode: 'supabase', needsGate: false, notice: null, data: fresh, error: null })
    } catch (error) {
      dataRef.current = null
      modeRef.current = 'supabase'
      setState({ ready: true, mode: 'supabase', needsGate: false, notice: NOTICES.syncFailed, data: null, error: friendly(error) })
    }
  }, [])

  const api = useMemo<Api>(() => {
    const deleteEventRemote = async (id: string): Promise<{ ok: boolean; error?: string }> => {
      const current = dataRef.current
      const event = current?.events.find((e) => e.id === id)
      if (event && current?.household.id && (
        (event.householdId && event.householdId !== current.household.id) ||
        (event.ownerHouseholdId && event.ownerHouseholdId !== current.household.id)
      )) {
        return { ok: false, error: 'Shared plans cannot be deleted.' }
      }
      const externalId = event?.externalId ?? null

      const removeLocally = () => {
        setState((prev) => {
          if (!prev.data) return prev
          const nextIgnores = externalId && !prev.data.syncIgnores.includes(externalId)
            ? [...prev.data.syncIgnores, externalId]
            : prev.data.syncIgnores
          const nextEvents = prev.data.events.filter((e) => e.id !== id)
          const nextData: Data = {
            ...prev.data,
            events: nextEvents,
            syncIgnores: nextIgnores,
          }
          dataRef.current = nextData
          if (modeRef.current === 'local') {
            saveLocal(nextData)
          }
          return { ...prev, data: nextData, error: null }
        })
      }

      if (modeRef.current === 'local' || !current) {
        if (!event) {
          return { ok: false, error: 'Nothing was removed — you may not have permission or it was already deleted.' }
        }
        removeLocally()
        return { ok: true }
      }

      try {
        const { data, error } = await supabase.rpc('delete_event', { p_id: id })
        if (error) {
          const isRpcMissing =
            error.code === 'PGRST202' ||
            error.code === '42883' ||
            error.message?.includes('PGRST202') ||
            error.message?.includes('delete_event')

          if (isRpcMissing) {
            const fallback = await supabase.from('events').delete().eq('id', id).select('id')
            if (fallback.error) {
              return { ok: false, error: friendly(fallback.error) }
            }
            const count = fallback.data?.length ?? 0
            if (count === 0) {
              return { ok: false, error: 'Nothing was removed — you may not have permission or it was already deleted.' }
            }
            removeLocally()
            return { ok: true }
          }
          return { ok: false, error: friendly(error) }
        }

        const count = typeof data === 'number' ? data : Number(data)
        if (count === 0) {
          return { ok: false, error: 'Nothing was removed — you may not have permission or it was already deleted.' }
        }

        removeLocally()
        return { ok: true }
      } catch (err) {
        return { ok: false, error: friendly(err) }
      }
    }

    return {
      ...state,
    status,
    setStatus,
    undo,
    clearUndo,
    clearError: () => setState((prev) => ({ ...prev, error: null })),
    retrySync: () => {
      setState((prev) => ({ ...prev, ready: false, error: null }))
      refresh(true)
    },
    refresh: (force = true) => {
      refresh(force)
    },
    reload: async () => {
      const id = state.data?.household.id
      if (id && state.mode === 'supabase') {
        try {
          await reload(id)
        } catch (err) {
          setState((current) => ({ ...current, error: friendly(err) }))
        }
      } else {
        refresh(true)
      }
    },
    createHousehold: async (name, passcode) => {
      const { data, error } = await supabase.rpc('create_household', { p_name: name.trim(), p_passcode: passcode })
      if (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        return
      }
      clearStoredHousehold()
      await adoptHousehold(String(data))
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
      clearStoredHousehold()
      await adoptHousehold(row.id)
    },
    leaveHousehold: async () => {
      try {
        const ep = await thisPhoneEndpoint()
        if (ep && modeRef.current === 'supabase') {
          const existing = dataRef.current?.pushDevices.find((item) => item.endpoint === ep)
          if (existing) {
            await supabase.from('push_subscriptions').delete().eq('id', existing.id)
          }
          await unsubscribeThisPhone()
        }
      } catch {
        // best-effort cleanup
      }
      clearStoredHousehold()
      try {
        localStorage.removeItem('hearth.speaker')
      } catch {
        // ignore storage restrictions
      }
      try {
        await supabase.auth.signOut()
      } catch {
        // ignore signOut failure
      }
      dataRef.current = null
      refresh(true)
    },
    deleteHousehold: async () => {
      const current = dataRef.current
      const householdId = current?.household.id
      if (modeRef.current === 'supabase' && householdId) {
        // Best-effort cleanup of this household's uploaded images before cascading DB delete
        try {
          const recipePaths = (current.recipes ?? [])
            .map((r) => r.photoPath)
            .filter((p): p is string => typeof p === 'string' && p.startsWith(`${householdId}/`))
          if (recipePaths.length > 0) {
            await supabase.storage.from('recipe-photos').remove(recipePaths)
          }
          const mediaPaths = [
            ...(current.people ?? []).map((p) => p.avatarPhotoPath),
            ...(current.messages ?? []).map((m) => m.photoPath),
            current.household.bannerPhotoPath,
          ].filter((p): p is string => typeof p === 'string' && p.startsWith(`${householdId}/`))
          if (mediaPaths.length > 0) {
            await supabase.storage.from('household-media').remove(mediaPaths)
          }
        } catch {
          // best-effort media cleanup
        }
        try {
          await unsubscribeThisPhone()
        } catch {
          // ignore
        }
        const { error } = await supabase.rpc('delete_household', { p_household: householdId })
        if (error) {
          const message = friendly(error)
          setState((prev) => ({ ...prev, error: message }))
          return message
        }
      }
      clearStoredHousehold()
      try {
        localStorage.removeItem('hearth.speaker')
      } catch {
        // ignore
      }
      try {
        await supabase.auth.signOut()
      } catch {
        // ignore
      }
      dataRef.current = null
      refresh(true)
      return null
    },
    renameHousehold: (name) => commit((data) => renameHousehold(data, name)),
    updateHouseholdSettings: (patch) => commit((data) => updateHouseholdSettings(data, patch)),
    restoreLocal: () => {
      const data = resetLocal()
      dataRef.current = data
      modeRef.current = 'local'
      setState({ ready: true, mode: 'local', needsGate: false, notice: 'Starter week restored on this phone.', data, error: null })
    },
    addPerson: (input) => commit((data) => addPerson(data, input)),
    updatePerson: (id, patch) => commit((data) => updatePerson(data, id, patch)),
    uploadPersonAvatar: async (personId, file) => {
      if (file.size > 5 * 1024 * 1024) {
        const message = 'Images need to be 5 MB or smaller.'
        setState((prev) => ({ ...prev, error: message }))
        throw new Error(message)
      }
      try {
        const path = modeRef.current === 'local'
          ? await readPhoto(file)
          : await (async () => {
              const householdId = dataRef.current?.household.id
              if (!householdId) throw new Error('Open the hearth first.')
              return uploadHouseholdAvatar(householdId, personId, file)
            })()
        commit((data) => updatePerson(data, personId, { avatarPhotoPath: path }))
        return path
      } catch (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        throw error
      }
    },
    uploadBannerPhoto: async (file) => {
      if (file.size > 5 * 1024 * 1024) {
        const message = 'Images need to be 5 MB or smaller.'
        setState((prev) => ({ ...prev, error: message }))
        throw new Error(message)
      }
      try {
        const path = modeRef.current === 'local'
          ? await readPhoto(file)
          : await (async () => {
              const householdId = dataRef.current?.household.id
              if (!householdId) throw new Error('Open the hearth first.')
              return uploadHouseholdBanner(householdId, file)
            })()
        commit((data) => updateHouseholdSettings(data, { bannerPhotoPath: path }))
        return path
      } catch (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        throw error
      }
    },
    uploadChatPhoto: async (file) => {
      if (file.size > 5 * 1024 * 1024) {
        const message = 'Photos need to be 5 MB or smaller.'
        setState((prev) => ({ ...prev, error: message }))
        throw new Error(message)
      }
      try {
        if (modeRef.current === 'local') return await readPhoto(file)
        const householdId = dataRef.current?.household.id
        if (!householdId) throw new Error('Open the hearth first.')
        return await uploadChatPhoto(householdId, file)
      } catch (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        throw error
      }
    },
    removePerson: (id) => commit((data) => removePerson(data, id)),
    addChore: (input) => commit((data) => addChore(data, input, householdDateISO(new Date(), data.household.timezone))),
    updateChore: (id, input) => commit((data) => updateChore(data, id, input, householdDateISO(new Date(), data.household.timezone))),
    removeChore: (id) => commit((data) => removeChore(data, id)),
    addInstance: (choreId, date, assigneeIds) => commit((data) => addInstance(data, choreId, date, assigneeIds)),
    setInstance: (id, patch) => commit((data) => setInstance(data, id, patch)),
    removeInstance: (id) => {
      const existing = dataRef.current?.instances.find((item) => item.id === id)
      const chore = existing ? dataRef.current?.chores.find((c) => c.id === existing.choreId) : null
      commit((data) => removeInstance(data, id))
      if (existing) {
        showUndo(`Removed ${chore?.name ?? 'chore'}`, () => {
          commit((data) => addInstance(data, existing.choreId, existing.date, existing.assigneeIds))
        })
      }
    },
    moveInstanceToDate: (id, date) => commit((data) => moveInstanceToDate(data, id, date)),
    planWeek: (weekStart, today) => commit((data) => planWeek(data, weekStart, today)),
    saveMeal: (input) => commit((data) => saveMeal(data, input)),
    removeMeal: (id) => {
      const existing = dataRef.current?.meals.find((m) => m.id === id)
      commit((data) => removeMeal(data, id))
      if (existing) {
        showUndo(`Removed ${existing.title}`, () => {
          commit((data) => saveMeal(data, {
            date: existing.date,
            title: existing.title,
            notes: existing.notes,
            recipeUrl: existing.recipeUrl,
            cookId: existing.cookId,
            cookIds: existing.cookIds,
            dinnerTime: existing.dinnerTime,
            recipeId: existing.recipeId,
          }))
        })
      }
    },
    addGrocery: (name) => commit((data) => addGrocery(data, name)),
    toggleGrocery: (id) => commit((data) => toggleGrocery(data, id)),
    updateGrocery: (id, name) => commit((data) => updateGrocery(data, id, name)),
    removeGrocery: (id) => {
      const existing = dataRef.current?.groceries.find((g) => g.id === id)
      commit((data) => removeGrocery(data, id))
      if (existing) {
        showUndo(`Removed ${existing.name}`, () => {
          commit((data) => addGrocery(data, existing.name))
        })
      }
    },
    clearDoneGroceries: () => commit((data) => clearDoneGroceries(data)),
    addHoneyDoItem: (title, createdBy) => commit((data) => addHoneyDoItem(data, { title, createdBy })),
    toggleHoneyDoItem: (id) => commit((data) => toggleHoneyDoItem(data, id)),
    clearDoneHoneyDoItems: () => commit((data) => clearDoneHoneyDoItems(data)),
    updateHoneyDoNotes: (id, notes) => commit((data) => updateHoneyDoNotes(data, id, notes)),
    addHoneyDoDetail: (input) => commit((data) => addHoneyDoDetail(data, input)),
    removeHoneyDoItem: (id) => {
      const existing = dataRef.current?.honeyDoItems?.find((i) => i.id === id)
      commit((data) => removeHoneyDoItem(data, id))
      if (existing) {
        showUndo(`Removed ${existing.title}`, () => {
          commit((data) => addHoneyDoItem(data, { title: existing.title, createdBy: existing.createdBy ?? null }))
        })
      }
    },
    removeHoneyDoDetail: (id) => commit((data) => removeHoneyDoDetail(data, id)),
    saveEvent: (input) => commit((data) => saveEvent(data, input)),
    skipEventDate: (id, date) => commit((data) => skipEventDate(data, id, date)),
    restoreEventDate: (id, date) => commit((data) => restoreEventDate(data, id, date)),
    syncPersonEvents: (personId, shareScope, sharedWithHouseholdId, sharedWithHouseholdIds) => commit((data) => syncPersonEvents(data, personId, shareScope, sharedWithHouseholdId, sharedWithHouseholdIds)),
    removeEvent: (id) => commit((data) => removeEvent(data, id)),
    deleteEventRemote,
    removeEventAsync: deleteEventRemote,
    saveRecipe: (input) => commit((data) => saveRecipe(data, input)),
    planRecipe: (recipeId, date) => commit((data) => planRecipe(data, recipeId, date)),
    removeRecipe: (id) => commit((data) => removeRecipe(data, id)),
    addIngredientsToGroceries: (recipeId, scale = 1, selectedIndices) => commit((data) => addIngredientsToGroceries(data, recipeId, scale, selectedIndices)),
    uploadRecipePhoto: async (recipeId, file) => {
      if (file.size > 5 * 1024 * 1024) {
        const message = 'Photos need to be 5 MB or smaller.'
        setState((prev) => ({ ...prev, error: message }))
        throw new Error(message)
      }
      try {
        if (modeRef.current === 'local') return await readPhoto(file)
        const householdId = dataRef.current?.household.id
        if (!householdId) throw new Error('Open the hearth first.')
        return await uploadRecipePhoto(householdId, recipeId, file)
      } catch (error) {
        setState((prev) => ({ ...prev, error: friendly(error) }))
        throw error
      }
    },
    sendMessage: (personId, text, addressee, photoPath) => commit((data) => sendMessage(data, personId, text, addressee, photoPath)),
    appendAssistantReply: (body, handledMessageId, authorLabel) => commit((data) => appendAssistantReply(data, body, handledMessageId, authorLabel)),
    setMessageStatus: (id, next) => commit((data) => setMessageStatus(data, id, next)),
    markPipSeen: () => commit((data) => markPipSeen(data)),
    dismissNote: (id) => commit((data) => dismissNote(data, id)),
    saveReminder: (input) => commit((data) => saveReminder(data, input)),
    completeReminder: (id) => commit((data) => completeReminder(data, id)),
    reopenReminder: (id) => commit((data) => reopenReminder(data, id)),
    removeReminder: (id) => commit((data) => removeReminder(data, id)),
    saveNotifyPrefs: (personId, notify) => commit((data) => saveNotifyPrefs(data, personId, notify)),
    enablePush: async (personId) => {
      const oldEndpoint = await thisPhoneEndpoint()
      const result = await subscribeThisPhone()
      if ('error' in result) {
        setState((prev) => ({ ...prev, error: result.error }))
        return result.error
      }
      if (oldEndpoint && oldEndpoint !== result.endpoint) {
        commit((data) => removePushDevice(data, oldEndpoint))
      }
      commit((data) => savePushDevice(data, { personId, endpoint: result.endpoint, p256dh: result.p256dh, authKey: result.authKey }))
      return undefined
    },
    disablePush: async () => {
      const endpoint = await thisPhoneEndpoint()
      await unsubscribeThisPhone()
      if (endpoint) commit((data) => removePushDevice(data, endpoint))
    },
    createCalendarFeed: (personId) => commit((data) => createCalendarFeed(data, personId)),
    updateCalendarFeed: (id, flags) => commit((data) => updateCalendarFeed(data, id, flags)),
    revokeCalendarFeed: (id) => commit((data) => revokeCalendarFeed(data, id)),
    }
  }, [adoptHousehold, clearUndo, commit, refresh, reload, showUndo, state, status, undo])

  return <HouseholdContext.Provider value={api}>{children}</HouseholdContext.Provider>
}

export function useHousehold(): Api {
  const value = useContext(HouseholdContext)
  if (!value) throw new Error('useHousehold must be used inside HouseholdProvider')
  return value
}

function readPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result ?? ''))
    reader.onerror = () => reject(new Error('That photo could not be read.'))
    reader.readAsDataURL(file)
  })
}
