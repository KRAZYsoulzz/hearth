import { useEffect, useMemo, useRef, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { AVATAR_LABELS, COLORS, PICKER_AVATARS, type AvatarId, type Message } from '../types.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { fetchOtherHouseholds } from '../lib/supabase.ts'
import { getPersonSyncPref, setPersonSyncPref } from '../lib/storage.ts'
import { addDays, householdDateISO, parseISODate, resolveTimeZone } from '../dates.ts'
import { ChevronIcon, FamilySharePicker, GearIcon, Sheet } from './bits.tsx'
import { Face, PersonMark } from './Face.tsx'

const QUICK_PROMPTS = [
  { label: '🍽️ Dinner', text: 'Can you suggest dinner ideas for tonight?' },
  { label: '🛒 Groceries', text: 'Add to groceries: ' },
  { label: '📅 Tomorrow', text: "What's on the schedule tomorrow?" },
  { label: '🧹 Chores', text: 'How are chores looking this week?' },
] as const

function formatMessageTime(iso: string, timeZone?: string | null): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', {
    timeZone: resolveTimeZone(timeZone),
    hour: 'numeric',
    minute: '2-digit',
  }).format(date)
}

function formatDayDivider(dayIso: string, todayIso: string): string {
  if (dayIso === todayIso) return 'Today'
  if (dayIso === addDays(todayIso, -1)) return 'Yesterday'
  const date = parseISODate(dayIso)
  const sameYear = dayIso.slice(0, 4) === todayIso.slice(0, 4)
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  })
}

export function UsView({
  active,
  focusMessageId,
  onFocusHandled,
  onOpenOptions,
}: {
  active: boolean
  focusMessageId?: string | null
  onFocusHandled?: () => void
  onOpenOptions?: () => void
}) {
  const api = useHousehold()
  const data = api.data
  const messages = useMemo(() => data?.messages ?? [], [data?.messages])

  // Speaker & chat state
  const [speaker, setSpeaker] = useState<string | null>(() => (
    typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
      ? localStorage.getItem('hearth.speaker')
      : null
  ))
  const [text, setText] = useState('')
  const threadRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const [highlightId, setHighlightId] = useState<string | null>(() => (
    focusMessageId && messages.some((m) => m.id === focusMessageId) ? focusMessageId : null
  ))
  const highlightTimerRef = useRef<number | null>(null)
  const lastReloadAttemptRef = useRef<string | null>(null)

  // Family member modal sheets
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null)
  const [addingPerson, setAddingPerson] = useState(false)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState<string>(COLORS[1])
  const [newAvatar, setNewAvatar] = useState<AvatarId>('man')

  // Mark assistant messages seen when active tab
  useEffect(() => {
    if (active) api.markPipSeen()
  }, [active, api])

  // Scroll messages to bottom on new messages
  useEffect(() => {
    if (focusMessageId) return
    const el = threadRef.current
    if (el) {
      el.scrollTop = el.scrollHeight
      const timer = setTimeout(() => {
        if (el) el.scrollTop = el.scrollHeight
      }, 50)
      return () => clearTimeout(timer)
    }
  }, [active, messages.length, focusMessageId])

  // Deep-link message focus
  useEffect(() => {
    if (!focusMessageId) return
    const exists = messages.some((m) => m.id === focusMessageId)
    if (exists) {
      lastReloadAttemptRef.current = null
      const el = document.getElementById(`msg-${focusMessageId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('bubble-focus')
      }
      setHighlightId(focusMessageId)
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current)
      }
      const targetEl = el
      const targetId = focusMessageId
      highlightTimerRef.current = window.setTimeout(() => {
        targetEl?.classList.remove('bubble-focus')
        setHighlightId((curr) => (curr === targetId ? null : curr))
        highlightTimerRef.current = null
      }, 4000)
      onFocusHandled?.()
    } else if (lastReloadAttemptRef.current !== focusMessageId) {
      lastReloadAttemptRef.current = focusMessageId
      if (api.reload) {
        void api.reload()
      } else if (api.refresh) {
        api.refresh()
      } else if (api.retrySync) {
        api.retrySync()
      }
    }
  }, [focusMessageId, messages, api, onFocusHandled])

  useEffect(() => {
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current)
      }
    }
  }, [])

  // Live refresh while messages screen is open
  const apiRef = useRef(api)
  useEffect(() => {
    apiRef.current = api
  }, [api])
  useEffect(() => {
    if (!active) return

    const triggerRefresh = () => {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return
      const current = apiRef.current
      if (current.reload) {
        void current.reload()
      } else if (current.refresh) {
        current.refresh()
      }
    }

    const interval = window.setInterval(triggerRefresh, 15000)

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        triggerRefresh()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    const onFocus = () => {
      triggerRefresh()
    }
    window.addEventListener('focus', onFocus)

    let capSub: Promise<{ remove: () => Promise<void> }> | null = null
    if (Capacitor.isNativePlatform()) {
      capSub = CapApp.addListener('appStateChange', (state) => {
        if (state.isActive) {
          triggerRefresh()
        }
      })
    }

    return () => {
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('focus', onFocus)
      if (capSub) {
        void capSub.then((h) => h.remove())
      }
    }
  }, [active])

  if (!data) return null

  const people = [...data.people].sort((a, b) => a.sortOrder - b.sortOrder)
  const chosen = speaker && people.some((person) => person.id === speaker) ? speaker : people[0]?.id ?? null
  const chosenPerson = people.find((p) => p.id === chosen) ?? null
  const selectedPerson = editingPersonId ? people.find((p) => p.id === editingPersonId) ?? null : null
  const assistantName = data.household.assistantName || 'House Pip'
  const isOffline = api.mode === 'local' || Boolean(api.notice)
  const householdTz = data.household.timezone
  const todayIso = householdDateISO(undefined, householdTz)

  const groupedMessages: Array<{ dayIso: string; label: string; items: Message[] }> = []
  for (const message of messages) {
    const dayIso = householdDateISO(message.createdAt, householdTz)
    const lastGroup = groupedMessages[groupedMessages.length - 1]
    if (lastGroup && lastGroup.dayIso === dayIso) {
      lastGroup.items.push(message)
    } else {
      groupedMessages.push({
        dayIso,
        label: formatDayDivider(dayIso, todayIso),
        items: [message],
      })
    }
  }

  function chooseSpeaker(id: string) {
    setSpeaker(id)
    if (typeof localStorage !== 'undefined' && typeof localStorage.setItem === 'function') {
      localStorage.setItem('hearth.speaker', id)
    }
  }

  function applyQuickPrompt(promptText: string) {
    setText(promptText)
    requestAnimationFrame(() => {
      const input = inputRef.current
      if (input) {
        input.focus()
        input.setSelectionRange(promptText.length, promptText.length)
      }
    })
  }

  return (
    <div className="stack us-view">
      {/* 1. Compact Family Roster Strip (tap any avatar to edit in a slide-up sheet) */}
      <section className="card us-family-bar" id="family" aria-label="Family members">
        <div className="us-family-bar-head">
          <span className="kicker">Our Family · {people.length}</span>
          <span className="us-family-hint">Tap to edit</span>
        </div>

        <div className="us-roster" role="group" aria-label="Family members">
          {people.map((person) => {
            const isSpeaker = person.id === chosen
            return (
              <button
                key={person.id}
                type="button"
                className={`us-roster-item${isSpeaker ? ' is-speaker' : ''}`}
                onClick={() => {
                  setAddingPerson(false)
                  setEditingPersonId(person.id)
                }}
                aria-label={`Edit ${person.name}`}
              >
                <span
                  className="us-avatar-ring"
                  style={{
                    borderColor: isSpeaker ? person.color : `${person.color}77`,
                    boxShadow: isSpeaker
                      ? `0 0 0 3px ${person.color}2e, 0 6px 14px rgba(90, 52, 28, 0.1)`
                      : '0 4px 10px rgba(90, 52, 28, 0.07)',
                  }}
                >
                  <Face
                    avatar={person.avatar}
                    photoPath={person.avatarPhotoPath}
                    color={person.color}
                    size={46}
                  />
                </span>
                <span className="us-roster-name">{person.name}</span>
              </button>
            )
          })}

          <button
            type="button"
            className="us-roster-item us-roster-add"
            onClick={() => {
              setEditingPersonId(null)
              setNewName('')
              setNewColor(COLORS[people.length % COLORS.length])
              setNewAvatar('man')
              setAddingPerson(true)
            }}
            aria-label="Add person"
          >
            <span className="us-avatar-ring is-add" aria-hidden="true">+</span>
            <span className="us-roster-name">Add</span>
          </button>
        </div>
      </section>

      {/* 2. Chat-first Messages Board */}
      <section className="inbox-messages-card" id="messages">
        <div className="inbox-messages-head">
          <div className="us-messages-title">
            <h2 className="subhead" style={{ margin: 0, fontSize: '1.25rem' }}>Messages</h2>
          </div>
          <span className={`inbox-bot-pill${isOffline ? ' is-offline' : ''}`}>
            <Face avatar="pip" color="#e8895a" size={20} />
            <span>{assistantName}</span>
            <i className="us-bot-dot" aria-hidden="true" />
          </span>
        </div>

        {messages.length === 0 ? (
          <div className="thread-empty" style={{ minHeight: '220px', justifyContent: 'center' }}>
            <Face avatar="pip" color="#e8895a" size={44} bob />
            <strong>The board is quiet</strong>
            <p className="meta">
              Ask {assistantName} to plan dinner, add to groceries, or leave a note for the house.
            </p>
          </div>
        ) : (
          <div
            ref={threadRef}
            className="thread"
            style={{ minHeight: '55vh', maxHeight: '70vh', overflowY: 'auto' }}
          >
            {groupedMessages.map((group) => (
              <div key={group.dayIso} className="thread-day-group">
                <div className="thread-day-divider" role="separator" aria-label={group.label}>
                  <span>{group.label}</span>
                </div>
                {group.items.map((message) => {
                  const person = data.people.find((item) => item.id === message.personId)
                  const pip = message.authorKind === 'assistant'
                  const authorName = pip
                    ? (message.authorLabel || assistantName)
                    : (person?.name ?? message.authorLabel)
                  return (
                    <article
                      key={message.id}
                      id={`msg-${message.id}`}
                      className={`bubble-row ${pip ? 'is-pip' : 'is-person'}${highlightId === message.id ? ' bubble-focus' : ''}`}
                    >
                      <div className="bubble-avatar">
                        {pip ? (
                          <Face avatar="pip" color="#e8895a" size={28} />
                        ) : (
                          <PersonMark person={person} size={28} />
                        )}
                      </div>
                      <div
                        className={`bubble ${pip ? 'pip' : 'person'}`}
                        style={pip ? undefined : { borderLeft: `3.5px solid ${person?.color ?? '#e8895a'}` }}
                      >
                        <div className="bubble-top">
                          <strong className="bubble-author">
                            {authorName}
                            {!pip && message.addressee === 'pip' && (
                              <span className="bubble-time"> to Pip</span>
                            )}
                          </strong>
                          <time className="bubble-time" dateTime={message.createdAt}>
                            {formatMessageTime(message.createdAt, householdTz)}
                          </time>
                        </div>
                        <p className="bubble-body">{message.body}</p>
                        {!pip && (
                          <div className="bubble-meta">
                            <button
                              className={`status status-${message.status}`}
                              type="button"
                              onClick={() => api.setMessageStatus(message.id, nextStatus(message.status))}
                              aria-label={`Status ${message.status}`}
                            >
                              {message.status === 'handled' ? '✓ Handled' : message.status === 'seen' ? 'Seen' : 'New'}
                            </button>
                          </div>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            ))}
          </div>
        )}

        <form
          className="composer"
          onSubmit={(event) => {
            event.preventDefault()
            if (!chosen || !text.trim()) return
            api.sendMessage(chosen, text.trim(), 'house_pip')
            setText('')
          }}
        >
          {/* Inline "Posting as" speaker switcher */}
          {people.length > 0 && (
            <div className="composer-speaker-bar" role="group" aria-label="Posting messages as">
              <span className="composer-speaker-label">As</span>
              <div className="composer-speaker-pills">
                {people.map((person) => {
                  const selected = person.id === chosen
                  return (
                    <button
                      key={person.id}
                      type="button"
                      className="composer-speaker-pill"
                      aria-pressed={selected}
                      style={selected ? { borderColor: person.color, background: `${person.color}1a` } : undefined}
                      onClick={() => chooseSpeaker(person.id)}
                    >
                      <PersonMark person={person} size={18} />
                      <span>{person.name}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {/* One-tap quick starters (auto-hide while typing) */}
          {!text.trim() && chosen && (
            <div className="composer-prompts" role="group" aria-label="Quick message starters">
              {QUICK_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  className="composer-prompt-chip"
                  onClick={() => applyQuickPrompt(item.text)}
                >
                  {item.label}
                </button>
              ))}
            </div>
          )}

          <div className="composer-row">
            <input
              ref={inputRef}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={
                !chosen
                  ? 'Add a family member first'
                  : `Message ${assistantName} as ${chosenPerson?.name ?? 'you'}…`
              }
              aria-label="Message"
              className="composer-input"
            />
            <button
              className="btn composer-send"
              type="submit"
              disabled={!chosen || !text.trim()}
            >
              Send
            </button>
          </div>
        </form>
      </section>

      {/* 3. Slim Settings & Offline Footer */}
      {(onOpenOptions || isOffline) && (
        <section className="us-footer-stack">
          {onOpenOptions && (
            <button
              type="button"
              className="card us-settings-row"
              onClick={onOpenOptions}
            >
              <span className="us-settings-icon" aria-hidden="true"><GearIcon size={19} /></span>
              <span className="us-settings-copy">
                <strong>Settings &amp; this phone</strong>
                <span>Notifications, calendar sync &amp; hearth setup</span>
              </span>
              <span className="us-settings-chevron" aria-hidden="true"><ChevronIcon size={18} /></span>
            </button>
          )}

          {isOffline && (
            <div className="us-offline-bar">
              <span className="meta">Offline mode · saved on this phone</span>
              <button
                className="btn secondary"
                type="button"
                onClick={() => api.retrySync()}
                style={{ minHeight: '34px', padding: '0 14px', fontSize: '0.84rem' }}
              >
                Reconnect
              </button>
            </div>
          )}
        </section>
      )}

      {/* Slide-up Sheet: Edit Family Member */}
      <Sheet
        open={Boolean(selectedPerson)}
        title={selectedPerson ? `Edit ${selectedPerson.name}` : 'Edit person'}
        onClose={() => setEditingPersonId(null)}
      >
        {selectedPerson && (
          <PersonEditor
            key={selectedPerson.id}
            id={selectedPerson.id}
            onClose={() => setEditingPersonId(null)}
          />
        )}
      </Sheet>

      {/* Slide-up Sheet: Add Family Member */}
      <Sheet
        open={addingPerson}
        title="Add family member"
        onClose={() => setAddingPerson(false)}
      >
        <form
          className="stack"
          style={{ gap: '14px' }}
          onSubmit={(event) => {
            event.preventDefault()
            if (!newName.trim()) return
            api.addPerson({ name: newName.trim(), color: newColor, avatar: newAvatar })
            setNewName('')
            setAddingPerson(false)
          }}
        >
          <div className="us-sheet-preview">
            <span
              className="us-avatar-ring us-avatar-ring-lg"
              style={{ borderColor: newColor }}
            >
              <Face avatar={newAvatar} color={newColor} size={64} bob />
            </span>
            <strong>{newName.trim() || 'New member'}</strong>
          </div>
          <label>
            Name
            <input
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              placeholder="Type their name..."
              autoFocus
              required
            />
          </label>
          <div className="stack" style={{ gap: '6px' }}>
            <span className="kicker">Avatar</span>
            <AvatarPicker avatar={newAvatar} color={newColor} onChange={setNewAvatar} />
          </div>
          <div className="stack" style={{ gap: '6px' }}>
            <span className="kicker">Color</span>
            <ColorPicker color={newColor} onChange={setNewColor} />
          </div>
          <div className="row-actions">
            <button className="btn secondary" type="button" onClick={() => setAddingPerson(false)}>
              Cancel
            </button>
            <button className="btn" type="submit" disabled={!newName.trim()}>
              Add person
            </button>
          </div>
        </form>
      </Sheet>
    </div>
  )
}

function nextStatus(status: 'new' | 'seen' | 'handled'): 'new' | 'seen' | 'handled' {
  if (status === 'new') return 'seen'
  if (status === 'seen') return 'handled'
  return 'new'
}

function PersonEditor({ id, onClose }: { id: string; onClose: () => void }) {
  const api = useHousehold()
  const person = api.data?.people.find((item) => item.id === id)
  const myHouseholdId = api.data?.household.id
  const [name, setName] = useState(person?.name ?? '')
  const [confirm, setConfirm] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [otherHouseholds, setOtherHouseholds] = useState<Array<{ id: string; name: string }>>([])
  const [syncPref, setSyncPref] = useState(() => getPersonSyncPref(id))

  useEffect(() => {
    if (myHouseholdId) {
      fetchOtherHouseholds(myHouseholdId).then(setOtherHouseholds).catch(() => {})
    }
  }, [myHouseholdId])

  if (!person) return null

  function commitName() {
    if (name.trim() && name.trim() !== person?.name) {
      api.updatePerson(id, { name: name.trim() })
    }
  }

  function handleToggleSync(enabled: boolean) {
    const nextIds =
      enabled && syncPref.householdIds.length === 0 && otherHouseholds.length > 0
        ? [otherHouseholds[0].id]
        : syncPref.householdIds
    const nextPref = { enabled, householdIds: nextIds }
    setSyncPref(nextPref)
    setPersonSyncPref(id, nextPref)
    const scope = enabled ? (nextIds.length > 1 ? 'multi' : 'household') : 'private'
    const targetId = enabled && nextIds.length === 1 ? nextIds[0] : null
    const targetIds = enabled && nextIds.length > 1 ? nextIds : []
    api.syncPersonEvents(id, scope, targetId, targetIds)
  }

  function handleChangeHouseholdIds(householdIds: string[]) {
    const nextPref = { enabled: syncPref.enabled && householdIds.length > 0, householdIds }
    setSyncPref(nextPref)
    setPersonSyncPref(id, nextPref)
    const scope = nextPref.enabled ? (householdIds.length > 1 ? 'multi' : 'household') : 'private'
    const targetId = nextPref.enabled && householdIds.length === 1 ? householdIds[0] : null
    const targetIds = nextPref.enabled && householdIds.length > 1 ? householdIds : []
    api.syncPersonEvents(id, scope, targetId, targetIds)
  }

  return (
    <div className="stack" style={{ gap: '14px' }}>
      <div className="us-sheet-preview">
        <span
          className="us-avatar-ring us-avatar-ring-lg"
          style={{ borderColor: person.color }}
        >
          <Face
            avatar={person.avatar}
            photoPath={person.avatarPhotoPath}
            color={person.color}
            size={64}
            bob
          />
        </span>
        <strong>{name.trim() || person.name}</strong>
      </div>

      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={commitName}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commitName()
              ;(event.currentTarget as HTMLInputElement).blur()
            }
          }}
        />
      </label>

      <div className="stack" style={{ gap: '8px' }}>
        <span className="kicker">Avatar</span>
        <AvatarPicker
          avatar={person.avatar}
          color={person.color}
          onChange={(avatar) => api.updatePerson(id, { avatar })}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <label
            className="btn secondary us-upload-btn"
            style={{ cursor: uploadingAvatar ? 'wait' : 'pointer' }}
          >
            {uploadingAvatar ? 'Uploading…' : person.avatarPhotoPath ? 'Replace custom photo' : 'Upload custom photo'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              style={{ display: 'none' }}
              disabled={uploadingAvatar}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (!file || !api.uploadPersonAvatar) return
                setAvatarError(null)
                setUploadingAvatar(true)
                void api.uploadPersonAvatar(id, file)
                  .catch((err: unknown) => {
                    setAvatarError(err instanceof Error ? err.message : 'Could not upload avatar.')
                  })
                  .finally(() => setUploadingAvatar(false))
              }}
            />
          </label>
          {person.avatarPhotoPath && (
            <button
              className="text-btn"
              type="button"
              onClick={() => api.updatePerson(id, { avatarPhotoPath: null })}
            >
              Use built-in icon
            </button>
          )}
        </div>
        {avatarError && <p className="form-error" style={{ margin: 0, fontSize: '0.82rem' }}>{avatarError}</p>}
      </div>

      <div className="stack" style={{ gap: '8px' }}>
        <span className="kicker">Color</span>
        <ColorPicker color={person.color} onChange={(color) => api.updatePerson(id, { color })} />
      </div>

      {otherHouseholds.length > 0 && (
        <div className="card stack" style={{ padding: '12px 14px', background: '#fffdfa', border: '1px solid var(--line)', boxShadow: 'none' }}>
          <p className="kicker" style={{ margin: 0 }}>Calendar Sync</p>
          <FamilySharePicker
            enabled={syncPref.enabled}
            onToggleEnabled={handleToggleSync}
            selectedHouseholdIds={syncPref.householdIds}
            onChangeSelectedHouseholdIds={handleChangeHouseholdIds}
            otherHouseholds={otherHouseholds}
            label={`Sync ${person.name}'s events with other families`}
          />
          <p className="hint" style={{ margin: '2px 0 0', fontSize: '0.8rem' }}>
            When enabled, all plans for {person.name} automatically sync with the selected families.
          </p>
        </div>
      )}

      <div className="us-sheet-danger">
        {confirm ? (
          <div className="row-actions" style={{ width: '100%' }}>
            <button
              className="btn danger"
              type="button"
              onClick={() => {
                api.removePerson(id)
                onClose()
              }}
            >
              Remove {person.name}
            </button>
            <button className="btn secondary" type="button" onClick={() => setConfirm(false)}>
              Keep
            </button>
          </div>
        ) : (
          <div className="section-row" style={{ width: '100%' }}>
            <button className="text-btn" type="button" onClick={() => setConfirm(true)}>
              Remove {person.name}
            </button>
            <button
              className="btn"
              type="button"
              onClick={() => {
                commitName()
                onClose()
              }}
            >
              Done
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

function AvatarPicker({ avatar, color, onChange }: { avatar: AvatarId; color: string; onChange: (avatar: AvatarId) => void }) {
  const customAvatar = !PICKER_AVATARS.includes(avatar as never) ? avatar : null
  return (
    <div className="chips" role="group" aria-label="Avatar">
      {customAvatar && (
        <button
          type="button"
          className="chip"
          aria-pressed={avatar === customAvatar}
          onClick={() => onChange(customAvatar)}
        >
          <Face avatar={customAvatar} color={color} size={30} />
          Custom
        </button>
      )}
      {PICKER_AVATARS.map((item) => (
        <button key={item} type="button" className="chip" aria-pressed={avatar === item} onClick={() => onChange(item)}>
          <Face avatar={item} color={color} size={30} />
          {AVATAR_LABELS[item]}
        </button>
      ))}
    </div>
  )
}

function ColorPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  return (
    <div className="swatches" role="group" aria-label="Color">
      {COLORS.map((item) => (
        <button
          key={item}
          type="button"
          aria-label={item}
          aria-pressed={color.toLowerCase() === item.toLowerCase()}
          style={{ background: item }}
          onClick={() => onChange(item)}
        />
      ))}
    </div>
  )
}
