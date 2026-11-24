import { useEffect, useMemo, useRef, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { AVATAR_LABELS, COLORS, PICKER_AVATARS, type AvatarId } from '../types.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { fetchOtherHouseholds } from '../lib/supabase.ts'
import { getPersonSyncPref, setPersonSyncPref } from '../lib/storage.ts'
import { formatStamp } from '../dates.ts'
import { FamilySharePicker } from './bits.tsx'
import { Face, PersonMark } from './Face.tsx'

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
  const [speaker, setSpeaker] = useState<string | null>(() => (typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function' ? localStorage.getItem('hearth.speaker') : null))
  const [text, setText] = useState('')
  const threadRef = useRef<HTMLDivElement>(null)
  const [highlightId, setHighlightId] = useState<string | null>(() => (
    focusMessageId && messages.some((m) => m.id === focusMessageId) ? focusMessageId : null
  ))
  const highlightTimerRef = useRef<number | null>(null)
  const lastReloadAttemptRef = useRef<string | null>(null)

  // Family section state (collapsed by default behind "Edit family")
  const [familyOpen, setFamilyOpen] = useState(() => (typeof window !== 'undefined' ? window.location.hash.includes('family') : false))
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null)
  const [addingPerson, setAddingPerson] = useState(false)
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(COLORS[1])
  const [avatar, setAvatar] = useState<AvatarId>('man')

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
  const selectedPerson = editingPersonId ? people.find((p) => p.id === editingPersonId) : null
  const isOffline = api.mode === 'local' || Boolean(api.notice)

  return (
    <div className="stack" style={{ gap: '20px' }}>
      {/* 1. Single header area: household name + family avatars ONCE (tap avatar to edit person) */}
      <section className="stack" style={{ gap: '10px' }}>
        <div className="section-row" style={{ alignItems: 'baseline' }}>
          <h2 className="subhead" style={{ margin: 0, fontSize: '1.4rem' }}>
            {data.household.name || 'Our Hearth'}
          </h2>
        </div>

        <div
          role="group"
          aria-label="Family members"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '12px',
            padding: '2px 0',
          }}
        >
          {people.map((person) => {
            const isEditing = familyOpen && editingPersonId === person.id
            return (
              <button
                key={person.id}
                type="button"
                onClick={() => {
                  if (editingPersonId === person.id && familyOpen) {
                    setEditingPersonId(null)
                  } else {
                    setEditingPersonId(person.id)
                    setFamilyOpen(true)
                    setAddingPerson(false)
                    setTimeout(() => {
                      document.getElementById('family')?.scrollIntoView({ behavior: 'smooth' })
                    }, 50)
                  }
                }}
                aria-expanded={isEditing}
                aria-label={`Edit ${person.name}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '6px',
                  background: 'transparent',
                  border: 0,
                  padding: 0,
                  cursor: 'pointer',
                  minWidth: '64px',
                }}
              >
                <span
                  style={{
                    width: '60px',
                    height: '60px',
                    borderRadius: '50%',
                    background: isEditing ? '#fff6df' : 'var(--card)',
                    border: isEditing ? `3px solid ${person.color}` : `2px solid ${person.color}66`,
                    boxShadow: isEditing ? `0 0 0 3px ${person.color}33, var(--shadow)` : 'var(--shadow)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                    transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                    transform: isEditing ? 'scale(1.05)' : 'scale(1)',
                  }}
                >
                  <Face avatar={person.avatar} photoPath={person.avatarPhotoPath} color={person.color} size={42} bob={isEditing} />
                </span>
                <span
                  style={{
                    fontSize: '0.85rem',
                    fontWeight: isEditing ? 800 : 700,
                    color: isEditing ? '#8a4b32' : 'var(--ink)',
                  }}
                >
                  {person.name}
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {/* 2. Messages: House Pip note composer + message/notes feed */}
      <section className="inbox-messages-card" id="messages">
        <div className="inbox-messages-head">
          <h2 className="subhead" style={{ margin: 0, fontSize: '1.25rem' }}>Messages</h2>
        </div>

        {messages.length === 0 ? (
          <div className="thread-empty" style={{ minHeight: '220px', justifyContent: 'center' }}>
            <Face avatar="pip" color="#e8895a" size={38} />
            <strong>The board is quiet</strong>
            <p className="meta">Ask {data.household.assistantName || 'House Pip'} to plan dinner, add to groceries, or message the house.</p>
          </div>
        ) : (
          <div
            ref={threadRef}
            className="thread"
            style={{ minHeight: '55vh', maxHeight: '70vh', overflowY: 'auto' }}
          >
            {messages.map((message) => {
              const person = data.people.find((item) => item.id === message.personId)
              const pip = message.authorKind === 'assistant'
              const authorName = pip ? (message.authorLabel || data.household.assistantName || 'House Pip') : (person?.name ?? message.authorLabel)
              return (
                <article
                  key={message.id}
                  id={`msg-${message.id}`}
                  className={`bubble-row ${pip ? 'is-pip' : 'is-person'}${highlightId === message.id ? ' bubble-focus' : ''}`}
                >
                  <div className="bubble-avatar">
                    {pip ? <Face avatar="pip" color="#e8895a" size={26} /> : <PersonMark person={person} size={26} />}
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
                      <time className="bubble-time" dateTime={message.createdAt}>{formatStamp(message.createdAt)}</time>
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
        )}

        <form
          className="composer"
          style={{ paddingTop: '10px' }}
          onSubmit={(event) => {
            event.preventDefault()
            if (!chosen || !text.trim()) return
            api.sendMessage(chosen, text.trim(), 'house_pip')
            setText('')
          }}
        >
          <div className="composer-row" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={!chosen ? 'Add a person first' : `Message ${data.household.assistantName || 'House Pip'} or the family…`}
              aria-label="Message"
              style={{
                flex: 1,
                fontSize: '0.98rem',
                padding: '12px 18px',
                minHeight: '48px',
                borderRadius: '999px',
                border: '1.5px solid var(--line)',
                background: 'var(--card)',
                boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
              }}
            />
            <button
              className="btn primary"
              type="submit"
              disabled={!chosen || !text.trim()}
              style={{
                minHeight: '48px',
                padding: '0 22px',
                fontSize: '0.96rem',
                fontWeight: 700,
                borderRadius: '999px',
                whiteSpace: 'nowrap',
              }}
            >
              Send
            </button>
          </div>
        </form>
      </section>

      {/* 3. Family: add/edit people (collapsed by default behind an "Edit family" button) */}
      <section className="stack" id="family" style={{ gap: '10px' }}>
        <div className="section-row">
          <h2 className="subhead" style={{ margin: 0, fontSize: '1.25rem' }}>Family</h2>
          <button
            className={familyOpen ? 'text-btn' : 'btn secondary'}
            type="button"
            onClick={() => {
              if (familyOpen) {
                setFamilyOpen(false)
                setEditingPersonId(null)
                setAddingPerson(false)
              } else {
                setFamilyOpen(true)
              }
            }}
          >
            {familyOpen ? 'Done' : 'Edit family'}
          </button>
        </div>

        {familyOpen && (
          <div className="card stack" style={{ gap: '12px', padding: '16px' }}>
            <div className="stack" style={{ gap: '6px' }}>
              {people.map((person) => {
                const isEditing = editingPersonId === person.id
                return (
                  <div
                    key={person.id}
                    className="section-row"
                    style={{
                      padding: '8px 0',
                      borderBottom: '1px solid var(--line)',
                      alignItems: 'center',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          width: '10px',
                          height: '10px',
                          borderRadius: '50%',
                          backgroundColor: person.color,
                          display: 'inline-block',
                        }}
                      />
                      <strong style={{ fontSize: '0.95rem' }}>{person.name}</strong>
                    </div>
                    <button
                      className="text-btn"
                      type="button"
                      onClick={() => {
                        setAddingPerson(false)
                        setEditingPersonId(isEditing ? null : person.id)
                      }}
                    >
                      {isEditing ? 'Close' : 'Edit'}
                    </button>
                  </div>
                )
              })}
            </div>

            {selectedPerson && (
              <PersonEditor
                key={selectedPerson.id}
                id={selectedPerson.id}
                onClose={() => setEditingPersonId(null)}
              />
            )}

            {addingPerson ? (
              <form
                className="card stack"
                style={{ padding: '14px', background: '#fffdfa', border: '1px solid var(--line)' }}
                onSubmit={(event) => {
                  event.preventDefault()
                  if (!name.trim()) return
                  api.addPerson({ name: name.trim(), color, avatar })
                  setName('')
                  setAddingPerson(false)
                }}
              >
                <div className="section-row">
                  <h3 style={{ margin: 0 }}>Add someone</h3>
                  <button className="text-btn" type="button" onClick={() => setAddingPerson(false)}>
                    Cancel
                  </button>
                </div>
                <label>
                  Name
                  <input
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="Type their name..."
                    autoFocus
                    required
                  />
                </label>
                <AvatarPicker avatar={avatar} color={color} onChange={setAvatar} />
                <ColorPicker color={color} onChange={setColor} />
                <button className="btn" type="submit" style={{ alignSelf: 'flex-start', marginTop: '6px' }}>
                  Add person
                </button>
              </form>
            ) : (
              <button
                className="btn secondary"
                type="button"
                onClick={() => {
                  setEditingPersonId(null)
                  setAddingPerson(true)
                }}
                style={{ alignSelf: 'flex-start', marginTop: '4px' }}
              >
                + Add person
              </button>
            )}
          </div>
        )}
      </section>

      {/* 4. This phone: per-phone settings like notifications/calendar sync/speaker */}
      <section className="card stack" style={{ gap: '14px', padding: '16px' }}>
        <div className="section-row">
          <h2 className="subhead" style={{ margin: 0, fontSize: '1.25rem' }}>This phone</h2>
          <span className="pill">Device settings</span>
        </div>

        {/* Speaker setting */}
        <div className="stack" style={{ gap: '6px' }}>
          <label htmlFor="this-phone-speaker" className="kicker" style={{ margin: 0 }}>Posting messages as</label>
          <select
            id="this-phone-speaker"
            value={chosen ?? ''}
            onChange={(e) => {
              const id = e.target.value
              setSpeaker(id)
              localStorage.setItem('hearth.speaker', id)
            }}
            style={{ width: '100%', maxWidth: '320px', padding: '8px 12px', borderRadius: '12px' }}
          >
            {people.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </div>

        {onOpenOptions && (
          <>
            <hr style={{ border: 0, borderTop: '1px solid var(--line)', margin: '2px 0' }} />
            <div className="section-row" style={{ alignItems: 'center' }}>
              <p className="meta" style={{ margin: 0 }}>
                Push notifications, calendar sync &amp; household settings
              </p>
              <button
                className="btn secondary"
                type="button"
                onClick={onOpenOptions}
                style={{ minHeight: '32px', padding: '0 12px', fontSize: '0.85rem' }}
              >
                Open Settings
              </button>
            </div>
          </>
        )}
      </section>

      {/* 5. Connection status pill with Reconnect button only when offline */}
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '8px',
          marginTop: '12px',
          paddingBottom: 'calc(var(--tabbar-clear) + 16px)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <span className="pill">
            {api.mode === 'local' ? 'On this phone' : 'Synced with the family'}
          </span>
          {isOffline && (
            <button
              className="btn secondary"
              type="button"
              onClick={() => api.retrySync()}
              style={{ minHeight: '30px', padding: '0 12px', fontSize: '0.85rem' }}
            >
              Reconnect
            </button>
          )}
        </div>
        {api.notice && (
          <p className="hint" style={{ textAlign: 'center', margin: 0 }}>
            {api.notice}
          </p>
        )}
      </div>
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
    <article className="card stack">
      <div className="section-row">
        <h3>Edit {person.name}</h3>
        <button className="text-btn" type="button" onClick={onClose}>
          Done
        </button>
      </div>
      <label>
        Name
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            if (name.trim() && name.trim() !== person.name) api.updatePerson(id, { name })
          }}
        />
      </label>
      <AvatarPicker
        avatar={person.avatar}
        color={person.color}
        onChange={(avatar) => api.updatePerson(id, { avatar })}
      />
      <div className="stack" style={{ gap: '6px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <label className="btn secondary" style={{ cursor: uploadingAvatar ? 'wait' : 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
            {uploadingAvatar ? 'Uploading…' : person.avatarPhotoPath ? 'Replace custom avatar' : 'Upload custom avatar'}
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
        {avatarError && <p className="error" style={{ margin: 0, fontSize: '0.82rem' }}>{avatarError}</p>}
      </div>
      <ColorPicker color={person.color} onChange={(color) => api.updatePerson(id, { color })} />
      {otherHouseholds.length > 0 && (
        <div className="card stack" style={{ padding: '12px 14px', background: '#fffdfa', border: '1px solid var(--line)' }}>
          <p className="kicker" style={{ margin: 0 }}>Calendar Sync</p>
          <FamilySharePicker
            enabled={syncPref.enabled}
            onToggleEnabled={handleToggleSync}
            selectedHouseholdIds={syncPref.householdIds}
            onChangeSelectedHouseholdIds={handleChangeHouseholdIds}
            otherHouseholds={otherHouseholds}
            label={`Sync ${person.name}'s events with other families`}
          />
          <p className="hint" style={{ margin: '4px 0 0', fontSize: '0.8rem' }}>
            When enabled, all plans for {person.name} automatically sync with the selected families.
          </p>
        </div>
      )}
      {confirm ? (
        <div className="row-actions">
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
          <button className="text-btn" type="button" onClick={() => setConfirm(false)}>
            Keep
          </button>
        </div>
      ) : (
        <button className="text-btn" type="button" onClick={() => setConfirm(true)}>
          Remove {person.name}
        </button>
      )}
    </article>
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
          <Face avatar={customAvatar} color={color} size={32} />
          Custom
        </button>
      )}
      {PICKER_AVATARS.map((item) => (
        <button key={item} type="button" className="chip" aria-pressed={avatar === item} onClick={() => onChange(item)}>
          <Face avatar={item} color={color} size={32} />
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
