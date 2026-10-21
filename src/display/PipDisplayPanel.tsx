import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../lib/supabase.ts'
import { getCannedPipReply, getDemoPipMessages } from './demoData.ts'
import type { DisplayPipMessage } from './types.ts'

const QUICK_QUESTIONS = [
  { id: 'dinner', label: "🍽 What's for dinner?", text: "What's for dinner?" },
  { id: 'today', label: "📅 What's on today?", text: "What's on today?" },
  { id: 'chores', label: '🧹 What chores are left?', text: 'What chores are left?' },
  { id: 'reminders', label: '⏰ Any reminders today?', text: 'Any reminders today?' },
  {
    id: 'groceries',
    label: '🛒 Add something to the grocery list…',
    text: 'Add to groceries: ',
    isDraft: true,
  },
]

const KEYBOARD_LETTERS = [
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
]

const KEYBOARD_SYMBOLS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '/', ':', ';', '(', ')', '$', '&', '@', '"'],
  ['.', ',', '?', '!', "'", '-', ':'],
]

export function PipDisplayPanel({
  token,
  isDemo,
  onClose,
}: {
  token: string | null
  isDemo: boolean
  onClose: () => void
}) {
  const [messages, setMessages] = useState<DisplayPipMessage[]>(() =>
    isDemo ? getDemoPipMessages() : []
  )
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [keyboardMode, setKeyboardMode] = useState<'letters' | 'symbols'>('letters')
  const [caps, setCaps] = useState(false)

  const threadEndRef = useRef<HTMLDivElement>(null)
  const lastTapRef = useRef<number>(0)

  const registerTap = useCallback(() => {
    lastTapRef.current = Date.now()
  }, [])

  useEffect(() => {
    lastTapRef.current = Date.now()
  }, [])

  // Auto-close after 2 minutes with no taps
  useEffect(() => {
    const timer = setInterval(() => {
      if (Date.now() - lastTapRef.current >= 120000) {
        onClose()
      }
    }, 3000)

    return () => clearInterval(timer)
  }, [onClose])

  // Fetch recent messages
  const fetchMessages = useCallback(async () => {
    if (isDemo || !token) return

    try {
      const { data, error: rpcError } = await supabase.rpc('display_recent_pip_messages', {
        p_token: token,
      })
      if (!rpcError && Array.isArray(data)) {
        setMessages(data as DisplayPipMessage[])
      }
    } catch (err) {
      console.error('Failed to load Pip messages', err)
    }
  }, [isDemo, token])

  // Initial fetch and poll every 7s
  useEffect(() => {
    void fetchMessages()
    const timer = setInterval(() => {
      void fetchMessages()
    }, 7000)

    return () => clearInterval(timer)
  }, [fetchMessages])

  // Auto-scroll to bottom of thread
  useEffect(() => {
    threadEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, sending])

  // Send message
  const handleSend = async (textToSend: string) => {
    registerTap()
    const text = textToSend.trim()
    if (!text || sending) return

    if (text.length > 200) {
      setError('Message exceeds 200 characters')
      return
    }

    setError(null)
    setSending(true)

    if (isDemo) {
      const userMsg: DisplayPipMessage = {
        id: `demo-${Date.now()}`,
        author_kind: 'person',
        author_label: 'Kitchen display',
        body: text,
        created_at: new Date().toISOString(),
      }
      setMessages((prev) => [...prev, userMsg])
      setDraft('')

      setTimeout(() => {
        const replyMsg: DisplayPipMessage = {
          id: `demo-reply-${Date.now()}`,
          author_kind: 'assistant',
          author_label: 'Pip',
          body: getCannedPipReply(text),
          created_at: new Date().toISOString(),
        }
        setMessages((prev) => [...prev, replyMsg])
        setSending(false)
      }, 2000)
      return
    }

    if (!token) {
      setError('Invalid display token')
      setSending(false)
      return
    }

    try {
      const { data, error: rpcError } = await supabase.rpc('display_post_message', {
        p_token: token,
        p_body: text,
      })

      const res = data as { ok?: boolean; error?: string; id?: string } | null
      if (rpcError || !res?.ok) {
        if (res?.error === 'rate_limited') {
          setError('Pip needs a minute — try again soon')
        } else {
          setError('Could not send message. Please try again.')
        }
      } else {
        setDraft('')
        await fetchMessages()
      }
    } catch {
      setError('Could not send message. Please try again.')
    } finally {
      setSending(false)
    }
  }

  const handleKeyPress = (char: string) => {
    registerTap()
    if (draft.length >= 200) return
    setError(null)
    const charToInsert = caps ? char.toUpperCase() : char
    setDraft((prev) => (prev + charToInsert).slice(0, 200))
  }

  const handleBackspace = () => {
    registerTap()
    setError(null)
    setDraft((prev) => prev.slice(0, -1))
  }

  const handleQuickQuestion = (item: (typeof QUICK_QUESTIONS)[number]) => {
    registerTap()
    if (item.isDraft) {
      setError(null)
      setDraft(item.text)
    } else {
      void handleSend(item.text)
    }
  }

  return (
    <div
      className="display-full-recipe-overlay display-pip-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Talk to Pip"
      onPointerDown={registerTap}
      onClick={registerTap}
    >
      {/* Top Navigation Bar */}
      <div className="display-full-recipe-bar display-pip-bar">
        <button
          type="button"
          className="display-back-btn display-touch-target"
          onClick={onClose}
          aria-label="Back to overview"
        >
          <span className="display-back-arrow">←</span>
          <span>Back</span>
        </button>

        <div className="display-pip-header-title">
          <span className="display-pip-header-emoji" aria-hidden="true">
            ✨
          </span>
          <span className="display-pip-header-text">Talk to Pip</span>
        </div>

        <div className="display-pip-header-status">
          {sending && <span className="display-pip-badge sending">Sending…</span>}
        </div>
      </div>

      {/* Main Split Layout */}
      <div className="display-pip-content-grid">
        {/* Left Column: Thread View */}
        <section className="display-pip-thread-pane" aria-label="Conversation history">
          <div className="display-pip-pane-head">
            <span className="display-pip-pane-title">Conversation</span>
            <span className="display-pip-pane-sub">Last {messages.length} messages</span>
          </div>

          <div className="display-pip-thread-list">
            {messages.length === 0 && !sending && (
              <div className="display-pip-empty-thread">
                <span>💬</span>
                <p>No recent messages with Pip.</p>
                <p className="display-pip-empty-hint">Tap a question or type below!</p>
              </div>
            )}

            {messages.map((m) => {
              const isAssistant = m.author_kind === 'assistant'
              const authorLabel = isAssistant
                ? m.author_label || 'Pip'
                : m.author_label || 'Kitchen display'

              return (
                <div
                  key={m.id}
                  className={`display-pip-bubble-row ${isAssistant ? 'assistant' : 'person'}`}
                >
                  <div className="display-pip-bubble">
                    <div className="display-pip-bubble-meta">
                      {isAssistant && <span className="display-pip-bubble-avatar">🧡</span>}
                      <span>{authorLabel}</span>
                    </div>
                    <div className="display-pip-bubble-body">{m.body}</div>
                  </div>
                </div>
              )
            })}

            {sending && (
              <div className="display-pip-bubble-row person sending">
                <div className="display-pip-bubble">
                  <div className="display-pip-bubble-meta">Kitchen display</div>
                  <div className="display-pip-bubble-body sending-dots">Sending…</div>
                </div>
              </div>
            )}

            <div ref={threadEndRef} />
          </div>

          {error && (
            <div className="display-pip-error-banner" role="alert">
              ⚠️ {error}
            </div>
          )}
        </section>

        {/* Right Column: Quick Questions + Draft + Keyboard */}
        <section className="display-pip-input-pane" aria-label="Type or ask Pip">
          {/* Quick-Ask Buttons */}
          <div className="display-pip-quick-section">
            <div className="display-pip-quick-grid">
              {QUICK_QUESTIONS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`display-pip-quick-btn display-touch-target ${
                    item.isDraft ? 'is-draft-action' : ''
                  }`}
                  onClick={() => handleQuickQuestion(item)}
                  disabled={sending}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          {/* Read-Only Draft Box */}
          <div className="display-pip-draft-card">
            <div className="display-pip-draft-display" tabIndex={-1} aria-label="Current draft">
              {draft ? (
                <span className="display-pip-draft-text">{draft}</span>
              ) : (
                <span className="display-pip-draft-placeholder">
                  Type a message with the keyboard below…
                </span>
              )}
              <span className="display-pip-cursor" aria-hidden="true">
                |
              </span>
            </div>

            <div className="display-pip-draft-tools">
              <span className="display-pip-char-counter" aria-live="polite">
                {draft.length} / 200
              </span>
              {draft.length > 0 && (
                <button
                  type="button"
                  className="display-pip-clear-btn"
                  onClick={() => {
                    registerTap()
                    setDraft('')
                  }}
                  aria-label="Clear draft"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* On-Screen QWERTY Keyboard */}
          <div className="display-pip-keyboard" role="group" aria-label="On-screen keyboard">
            {keyboardMode === 'letters' ? (
              <>
                {/* Row 1 */}
                <div className="display-pip-key-row">
                  {KEYBOARD_LETTERS[0].map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      className="display-pip-key display-touch-target"
                      onClick={() => handleKeyPress(letter)}
                      disabled={sending}
                    >
                      {caps ? letter.toUpperCase() : letter}
                    </button>
                  ))}
                </div>

                {/* Row 2 */}
                <div className="display-pip-key-row indent">
                  {KEYBOARD_LETTERS[1].map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      className="display-pip-key display-touch-target"
                      onClick={() => handleKeyPress(letter)}
                      disabled={sending}
                    >
                      {caps ? letter.toUpperCase() : letter}
                    </button>
                  ))}
                </div>

                {/* Row 3 */}
                <div className="display-pip-key-row">
                  <button
                    type="button"
                    className={`display-pip-key key-func key-caps display-touch-target ${
                      caps ? 'is-active' : ''
                    }`}
                    onClick={() => {
                      registerTap()
                      setCaps((c) => !c)
                    }}
                    aria-label="Caps lock"
                  >
                    ⇧ Caps
                  </button>

                  {KEYBOARD_LETTERS[2].map((letter) => (
                    <button
                      key={letter}
                      type="button"
                      className="display-pip-key display-touch-target"
                      onClick={() => handleKeyPress(letter)}
                      disabled={sending}
                    >
                      {caps ? letter.toUpperCase() : letter}
                    </button>
                  ))}

                  <button
                    type="button"
                    className="display-pip-key key-func key-backspace display-touch-target"
                    onClick={handleBackspace}
                    disabled={draft.length === 0 || sending}
                    aria-label="Backspace"
                  >
                    ⌫
                  </button>
                </div>

                {/* Row 4 */}
                <div className="display-pip-key-row">
                  <button
                    type="button"
                    className="display-pip-key key-func key-mode display-touch-target"
                    onClick={() => {
                      registerTap()
                      setKeyboardMode('symbols')
                    }}
                  >
                    ?123
                  </button>

                  <button
                    type="button"
                    className="display-pip-key key-space display-touch-target"
                    onClick={() => handleKeyPress(' ')}
                    disabled={sending}
                    aria-label="Space bar"
                  >
                    Space
                  </button>

                  <button
                    type="button"
                    className="display-pip-key key-punct display-touch-target"
                    onClick={() => handleKeyPress('.')}
                    disabled={sending}
                  >
                    .
                  </button>

                  <button
                    type="button"
                    className="display-pip-key key-send display-touch-target"
                    onClick={() => handleSend(draft)}
                    disabled={draft.trim().length === 0 || sending}
                  >
                    Send ↵
                  </button>
                </div>
              </>
            ) : (
              <>
                {/* Row 1 Numbers */}
                <div className="display-pip-key-row">
                  {KEYBOARD_SYMBOLS[0].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      className="display-pip-key display-touch-target"
                      onClick={() => handleKeyPress(sym)}
                      disabled={sending}
                    >
                      {sym}
                    </button>
                  ))}
                </div>

                {/* Row 2 Symbols */}
                <div className="display-pip-key-row indent">
                  {KEYBOARD_SYMBOLS[1].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      className="display-pip-key display-touch-target"
                      onClick={() => handleKeyPress(sym)}
                      disabled={sending}
                    >
                      {sym}
                    </button>
                  ))}
                </div>

                {/* Row 3 Punctuation + Backspace */}
                <div className="display-pip-key-row">
                  <button
                    type="button"
                    className="display-pip-key key-func key-mode display-touch-target"
                    onClick={() => {
                      registerTap()
                      setKeyboardMode('letters')
                    }}
                  >
                    ABC
                  </button>

                  {KEYBOARD_SYMBOLS[2].map((sym) => (
                    <button
                      key={sym}
                      type="button"
                      className="display-pip-key display-touch-target"
                      onClick={() => handleKeyPress(sym)}
                      disabled={sending}
                    >
                      {sym}
                    </button>
                  ))}

                  <button
                    type="button"
                    className="display-pip-key key-func key-backspace display-touch-target"
                    onClick={handleBackspace}
                    disabled={draft.length === 0 || sending}
                    aria-label="Backspace"
                  >
                    ⌫
                  </button>
                </div>

                {/* Row 4 */}
                <div className="display-pip-key-row">
                  <button
                    type="button"
                    className="display-pip-key key-func key-mode display-touch-target"
                    onClick={() => {
                      registerTap()
                      setKeyboardMode('letters')
                    }}
                  >
                    ABC
                  </button>

                  <button
                    type="button"
                    className="display-pip-key key-space display-touch-target"
                    onClick={() => handleKeyPress(' ')}
                    disabled={sending}
                    aria-label="Space bar"
                  >
                    Space
                  </button>

                  <button
                    type="button"
                    className="display-pip-key key-punct display-touch-target"
                    onClick={() => handleKeyPress(',')}
                    disabled={sending}
                  >
                    ,
                  </button>

                  <button
                    type="button"
                    className="display-pip-key key-send display-touch-target"
                    onClick={() => handleSend(draft)}
                    disabled={draft.trim().length === 0 || sending}
                  >
                    Send ↵
                  </button>
                </div>
              </>
            )}
          </div>
        </section>
      </div>
    </div>
  )
}
