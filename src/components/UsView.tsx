import { useEffect, useMemo, useRef, useState } from 'react'
import { App as CapApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { AVATAR_LABELS, COLORS, PICKER_AVATARS, type AvatarId, type Message } from '../types.ts'
import { useHousehold } from '../state/HouseholdContext.tsx'
import { cachedHouseholdMediaUrl, fetchOtherHouseholds, householdMediaUrl } from '../lib/supabase.ts'
import { askBuiltInAssistant } from '../lib/assistant.ts'
import { isFoodProfileComplete, summarizePersonFoodProfile } from '../lib/foodProfiles.ts'
import { getPersonSyncPref, setPersonSyncPref } from '../lib/storage.ts'
import { addDays, householdDateISO, parseISODate, resolveTimeZone } from '../dates.ts'
import { FamilySharePicker, Sheet } from './bits.tsx'
import { Face, PersonMark } from './Face.tsx'
import { MealOnboardingSheet } from './MealOnboardingSheet.tsx'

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
}: {
  active: boolean
  focusMessageId?: string | null
  onFocusHandled?: () => void
  onOpenOptions?: () => void
}) {
  const api = useHousehold()
  const data = api.data
  const messages = useMemo(() => data?.messages ?? [], [data?.messages])

  // Chat state
  const [speaker] = useState<string | null>(() => (
    typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function'
      ? localStorage.getItem('hearth.speaker')
      : null
  ))
  const [text, setText] = useState('')
  const [pendingPhotoFile, setPendingPhotoFile] = useState<File | null>(null)
  const [pendingPhotoPreview, setPendingPhotoPreview] = useState<string | null>(null)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)
  const [assistantBusy, setAssistantBusy] = useState(false)
  const [chatNotice, setChatNotice] = useState<string | null>(null)
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const threadRef = useRef<HTMLDivElement>(null)
  const [highlightId, setHighlightId] = useState<string | null>(() => (
    focusMessageId && messages.some((m) => m.id === focusMessageId) ? focusMessageId : null
  ))
  const highlightTimerRef = useRef<number | null>(null)
  const lastReloadAttemptRef = useRef<string | null>(null)

  // Family member & meal onboarding modal sheets
  const [editingPersonId, setEditingPersonId] = useState<string | null>(null)
  const [addingPerson, setAddingPerson] = useState(false)
  const [mealOnboardOpen, setMealOnboardOpen] = useState(false)
  const [mealOnboardPersonId, setMealOnboardPersonId] = useState<string | null>(null)
  const [newName, setNewName] = useState('')
  const [newColor, setNewColor] = useState<string>(COLORS[1])
  const [newAvatar, setNewAvatar] = useState<AvatarId>('man')

  // Clean up object URL for staged photo preview
  useEffect(() => {
    return () => {
      if (pendingPhotoPreview) URL.revokeObjectURL(pendingPhotoPreview)
    }
  }, [pendingPhotoPreview])

  // Mark assistant messages seen when active tab
  useEffect(() => {
    if (active) api.markPipSeen()
  }, [active, api])

  // Scroll to newest message when opening Us or receiving/sending a message
  useEffect(() => {
    if (!active || focusMessageId || (messages.length === 0 && !assistantBusy)) return
    const scrollToBottom = () => {
      const el = threadRef.current
      if (!el) return
      el.scrollTop = el.scrollHeight
    }
    scrollToBottom()
    const raf = typeof requestAnimationFrame === 'function' ? requestAnimationFrame(scrollToBottom) : 0
    const timer = setTimeout(scrollToBottom, 80)
    return () => {
      if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf)
      clearTimeout(timer)
    }
  }, [active, messages.length, focusMessageId, assistantBusy])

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
  const builtInEnabled = data.household.builtInAssistant !== false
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

  function clearStagedPhoto() {
    if (pendingPhotoPreview) URL.revokeObjectURL(pendingPhotoPreview)
    setPendingPhotoFile(null)
    setPendingPhotoPreview(null)
  }

  function handleSelectPhoto(file: File) {
    setChatNotice(null)
    if (file.size > 5 * 1024 * 1024) {
      setChatNotice('Photos need to be 5 MB or smaller.')
      return
    }
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/gif']
    if (file.type && !allowed.includes(file.type)) {
      setChatNotice('Use a JPEG, PNG, WEBP, or GIF photo.')
      return
    }
    if (pendingPhotoPreview) URL.revokeObjectURL(pendingPhotoPreview)
    setPendingPhotoFile(file)
    setPendingPhotoPreview(URL.createObjectURL(file))
  }

  async function handleSend(event: React.FormEvent) {
    event.preventDefault()
    if (!chosen || (!text.trim() && !pendingPhotoFile) || uploadingPhoto) return
    setChatNotice(null)
    navigator.vibrate?.(8)

    const outgoingText = text.trim() || (pendingPhotoFile ? 'Turn this into a recipe card if it is a recipe!' : '')
    const photoFile = pendingPhotoFile
    setText('')
    clearStagedPhoto()

    let uploadedPhotoPath: string | null = null
    if (photoFile && api.uploadChatPhoto) {
      setUploadingPhoto(true)
      try {
        uploadedPhotoPath = await api.uploadChatPhoto(photoFile)
      } catch (err) {
        setChatNotice(err instanceof Error ? err.message : 'Could not upload photo.')
        setUploadingPhoto(false)
        return
      }
      setUploadingPhoto(false)
    }

    const sendErr = api.sendMessage(chosen, outgoingText, 'house_pip', uploadedPhotoPath)
    if (sendErr) {
      setChatNotice(sendErr)
      return
    }

    if (!builtInEnabled) return

    // Grab the newly added message id if present on latest state
    const latestData = apiRef.current.data ?? data
    if (!latestData) return
    const latestMsg = [...latestData.messages].reverse().find(
      (m) => m.authorKind === 'person' && m.body === outgoingText,
    )

    setAssistantBusy(true)
    try {
      const result = await askBuiltInAssistant({
        mode: api.mode,
        data: latestData,
        messageId: latestMsg?.id,
        body: outgoingText,
        authorLabel: chosenPerson?.name ?? 'Family',
        photoPath: uploadedPhotoPath,
        photoFile,
      })

      if (!result.ok) {
        setChatNotice(result.error || `${assistantName} couldn't reply right now.`)
      } else if (!result.skipped) {
        if (result.persisted) {
          if (api.reload) await api.reload()
        } else {
          // Local mode: apply returned actions and assistant reply locally
          for (const action of result.actions ?? []) {
            if (action.type === 'add_groceries' && Array.isArray(action.items)) {
              for (const item of action.items) api.addGrocery(item)
            } else if (action.type === 'save_recipe' && action.recipe) {
              const rec = action.recipe
              api.saveRecipe({
                title: rec.title,
                subtitle: rec.subtitle ?? '',
                emoji: rec.emoji ?? '🍽️',
                kind: rec.kind === 'treat' ? 'treat' : 'dinner',
                servings: rec.servings ?? 4,
                servingsLabel: rec.servingsLabel ?? '',
                prepMinutes: rec.prepMinutes ?? null,
                cookMinutes: rec.cookMinutes ?? null,
                timingLabel: rec.timingLabel ?? '',
                proteinNote: rec.proteinNote ?? '',
                ingredients: rec.ingredients ?? [],
                steps: Array.isArray(rec.steps) ? rec.steps.join('\n') : String(rec.steps ?? ''),
                footer: rec.footer ?? `Made with love by ${assistantName} 🧡`,
                sourceUrl: '',
                photoPath: '',
                calories: rec.calories ?? null,
                proteinG: rec.proteinG ?? null,
                carbsG: rec.carbsG ?? null,
                fatG: rec.fatG ?? null,
                fiberG: rec.fiberG ?? null,
                sugarG: rec.sugarG ?? null,
                sodiumMg: rec.sodiumMg ?? null,
              })
            } else if (action.type === 'plan_meal' && action.meal) {
              api.saveMeal({
                date: action.meal.date,
                title: action.meal.title,
                notes: action.meal.notes ?? '',
                recipeUrl: '',
                dinnerTime: action.meal.dinnerTime ?? null,
              })
            } else if (action.type === 'add_reminder' && action.reminder) {
              api.saveReminder({
                body: action.reminder.body,
                dueAt: action.reminder.dueAt,
                personId: null,
                repeat: action.reminder.repeat ?? 'none',
              })
            } else if (action.type === 'add_honey_do' && action.honeyDo) {
              api.addHoneyDoItem(action.honeyDo.title, chosen)
            } else if (action.type === 'add_chore' && action.chore) {
              api.addChore({
                name: action.chore.name,
                timesPerWeek: action.chore.timesPerWeek ?? 1,
                durationMinutes: action.chore.durationMinutes ?? 15,
                daysOfWeek: action.chore.daysOfWeek ?? null,
              })
            }
          }
          if (result.memoryUpdate) {
            const existing = latestData.household.assistantMemory?.trim() ?? ''
            if (!existing.toLowerCase().includes(result.memoryUpdate.toLowerCase())) {
              const nextMem = existing ? `${existing}\n- ${result.memoryUpdate}` : `- ${result.memoryUpdate}`
              api.updateHouseholdSettings({ assistantMemory: nextMem })
            }
          }
          if (result.reply && api.appendAssistantReply) {
            api.appendAssistantReply(result.reply, latestMsg?.id, assistantName)
          }
        }
      }
    } catch (err) {
      setChatNotice(err instanceof Error ? err.message : `${assistantName} couldn't reach the server right now.`)
    } finally {
      setAssistantBusy(false)
    }
  }

  return (
    <div className="stack us-view">
      {/* 1. Compact Pinned Family Roster Strip (tap any avatar to edit in a slide-up sheet) */}
      <section className="card us-family-bar" id="family" aria-label="Family members">
        <div className="us-roster" role="group" aria-label="Family members">
          {people.map((person) => (
            <button
              key={person.id}
              type="button"
              className="us-roster-item"
              onClick={() => {
                setAddingPerson(false)
                setEditingPersonId(person.id)
              }}
              aria-label={`Edit ${person.name}`}
            >
              <span
                className="us-avatar-ring"
                style={{
                  borderColor: person.color,
                  boxShadow: '0 3px 8px rgba(90, 52, 28, 0.08)',
                }}
              >
                <Face
                  avatar={person.avatar}
                  photoPath={person.avatarPhotoPath}
                  color={person.color}
                  size={40}
                />
              </span>
              <span className="us-roster-name">{person.name}</span>
            </button>
          ))}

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

      {/* 2. Chat Messages Feed */}
      <section className="inbox-messages-card" id="messages">
        <div className="inbox-messages-head">
          <div className="us-messages-title">
            <h2 className="subhead" style={{ margin: 0, fontSize: '1.2rem' }}>Messages</h2>
          </div>
          <span className={`inbox-bot-pill${isOffline ? ' is-offline' : ''}`}>
            <Face avatar="pip" color="#e8895a" size={20} />
            <span>{assistantName}</span>
            <i className="us-bot-dot" aria-hidden="true" />
          </span>
        </div>

        {messages.length === 0 && !assistantBusy ? (
          <div className="thread-empty us-thread-empty">
            <Face avatar="pip" color="#e8895a" size={44} bob />
            <strong>The board is quiet</strong>
            {builtInEnabled && (
              <p className="meta" style={{ margin: '4px 0 0', textAlign: 'center', maxWidth: '280px' }}>
                Ask {assistantName} to plan dinners, add groceries, or snap a recipe photo to make a card.
              </p>
            )}
          </div>
        ) : (
          <div
            ref={threadRef}
            className="thread us-thread"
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
                        {message.photoPath && (
                          <ChatPhoto path={message.photoPath} onOpen={setLightboxUrl} />
                        )}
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
            {assistantBusy && (
              <article className="bubble-row is-pip" aria-live="polite">
                <div className="bubble-avatar">
                  <Face avatar="pip" color="#e8895a" size={28} bob />
                </div>
                <div className="bubble pip chat-thinking-bubble">
                  <span className="chat-thinking-label">{assistantName} is working on it</span>
                  <span className="chat-thinking-dots" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </article>
            )}
          </div>
        )}
        {isOffline && (
          <div className="us-offline-bar">
            <span className="meta">Offline · saved on this phone</span>
            <button
              className="btn secondary btn-sm"
              type="button"
              onClick={() => api.retrySync()}
            >
              Reconnect
            </button>
          </div>
        )}
        {chatNotice && (
          <div className="chat-notice-bar" role="status">
            <span>{chatNotice}</span>
            <button type="button" className="text-btn" onClick={() => setChatNotice(null)}>Dismiss</button>
          </div>
        )}

        {/* 3. Pinned Chat Composer with Photo Attachment */}
        <form
          className="composer us-composer-dock"
          onSubmit={(event) => void handleSend(event)}
        >
          {pendingPhotoPreview && (
            <div className="composer-photo-strip">
              <img src={pendingPhotoPreview} alt="Attached preview" className="composer-photo-thumb" />
              <div className="composer-photo-info">
                <strong>Photo ready</strong>
                <span className="meta">Snap a recipe card, fridge, or part — add a note or send!</span>
              </div>
              <button
                type="button"
                className="composer-photo-remove"
                onClick={clearStagedPhoto}
                aria-label="Remove attached photo"
              >
                ×
              </button>
            </div>
          )}
          <div className="composer-row">
            <input
              ref={photoInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              style={{ display: 'none' }}
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) handleSelectPhoto(file)
              }}
            />
            <button
              type="button"
              className="composer-photo-btn"
              disabled={!chosen || uploadingPhoto}
              onClick={() => photoInputRef.current?.click()}
              aria-label="Attach photo"
              title="Attach recipe or household photo"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            </button>
            <input
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder={
                !chosen
                  ? 'Add a family member first'
                  : pendingPhotoFile
                    ? 'Add a note (optional)…'
                    : `Message ${assistantName}…`
              }
              aria-label="Message"
              className="composer-input"
            />
            <button
              className="btn composer-send"
              type="submit"
              disabled={!chosen || (!text.trim() && !pendingPhotoFile) || uploadingPhoto}
            >
              {uploadingPhoto ? '…' : 'Send'}
            </button>
          </div>
        </form>
      </section>

      {/* Lightbox for viewing attached chat photo */}
      {lightboxUrl && (
        <div
          className="chat-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Attached photo"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            type="button"
            className="chat-lightbox-close"
            onClick={() => setLightboxUrl(null)}
            aria-label="Close photo"
          >
            ×
          </button>
          <img
            src={lightboxUrl}
            alt="Chat attachment"
            className="chat-lightbox-img"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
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
            onOpenMealProfile={(pid) => {
              setEditingPersonId(null)
              setMealOnboardPersonId(pid)
              setMealOnboardOpen(true)
            }}
          />
        )}
      </Sheet>

      {/* Slide-up Sheet: Family Meal Onboarding Questionnaire */}
      <MealOnboardingSheet
        open={mealOnboardOpen}
        initialPersonId={mealOnboardPersonId}
        onClose={() => setMealOnboardOpen(false)}
      />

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

function ChatPhoto({ path, onOpen }: { path: string; onOpen: (url: string) => void }) {
  const cached = cachedHouseholdMediaUrl(path)
  const [resolvedUrl, setResolvedUrl] = useState<string | null>(null)
  const url = cached ?? resolvedUrl

  useEffect(() => {
    if (cached) return
    let active = true
    void householdMediaUrl(path).then((next) => {
      if (active && next) setResolvedUrl(next)
    })
    return () => {
      active = false
    }
  }, [path, cached])

  if (!url) return null
  return (
    <button
      type="button"
      className="bubble-photo-btn"
      onClick={() => onOpen(url)}
      aria-label="View attached photo"
    >
      <img src={url} alt="Attached in chat" className="bubble-photo-img" loading="lazy" />
    </button>
  )
}

function nextStatus(status: 'new' | 'seen' | 'handled'): 'new' | 'seen' | 'handled' {
  if (status === 'new') return 'seen'
  if (status === 'seen') return 'handled'
  return 'new'
}

function PersonEditor({
  id,
  onClose,
  onOpenMealProfile,
}: {
  id: string
  onClose: () => void
  onOpenMealProfile: (personId: string) => void
}) {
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

  const hasMealProfile = isFoodProfileComplete(person.foodProfile)
  const mealSummary = summarizePersonFoodProfile(person)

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

      {/* Meal & Taste Profile Card */}
      <div className="card stack" style={{ padding: '12px 14px', background: '#fffdfa', border: '1px solid var(--line)', boxShadow: 'none', gap: '8px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
          <span className="kicker" style={{ margin: 0 }}>Meal &amp; Taste Profile</span>
          <span className="meta" style={{ fontSize: '0.78rem' }}>
            {hasMealProfile ? '✓ Saved' : 'Not set yet'}
          </span>
        </div>
        <p className="meta" style={{ margin: 0, fontSize: '0.84rem' }}>
          {mealSummary
            ? mealSummary.replace(/^- \*\*[^*]+\*\*:\s*/, '')
            : 'Likes, dislikes, allergies, health goals & eating quirks for recipe cards and meal planning.'}
        </p>
        <button
          type="button"
          className="btn secondary btn-sm"
          style={{ alignSelf: 'flex-start' }}
          onClick={() => onOpenMealProfile(person.id)}
        >
          {hasMealProfile ? `Edit ${person.name}'s meal profile` : `Set up ${person.name}'s meal profile`}
        </button>
      </div>

      <div className="stack" style={{ gap: '8px' }}>
        <span className="kicker">Avatar</span>
        <AvatarPicker
          avatar={person.avatar}
          color={person.color}
          hasUploadedPhoto={Boolean(person.avatarPhotoPath)}
          onChange={(avatar) => api.updatePerson(id, { avatar, avatarPhotoPath: null })}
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

function AvatarPicker({
  avatar,
  color,
  hasUploadedPhoto = false,
  onChange,
}: {
  avatar: AvatarId
  color: string
  hasUploadedPhoto?: boolean
  onChange: (avatar: AvatarId) => void
}) {
  const customAvatar = !PICKER_AVATARS.includes(avatar as never) ? avatar : null
  return (
    <div className="chips" role="group" aria-label="Avatar">
      {customAvatar && (
        <button
          type="button"
          className="chip"
          aria-pressed={!hasUploadedPhoto && avatar === customAvatar}
          onClick={() => onChange(customAvatar)}
        >
          <Face avatar={customAvatar} color={color} size={30} />
          Custom
        </button>
      )}
      {PICKER_AVATARS.map((item) => (
        <button key={item} type="button" className="chip" aria-pressed={!hasUploadedPhoto && avatar === item} onClick={() => onChange(item)}>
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
