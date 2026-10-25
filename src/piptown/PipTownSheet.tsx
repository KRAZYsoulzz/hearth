import { useEffect, useRef, useState } from 'react'
import type { PipBot } from './types.ts'
import type { MessageAddressee } from '../types.ts'
import { Sheet } from '../components/bits.tsx'
import { formatReplyBody, resolveReplyAddressee } from './reply.ts'

interface PipTownSheetProps {
  bot: PipBot | null
  open: boolean
  onClose: () => void
  isAskMode?: boolean
  householdId?: string | null
  currentPersonId?: string | null
  onSendMessage?: (text: string, addressee: MessageAddressee) => Promise<{ ok: boolean; error?: string } | void> | void
  sendMessage?: (personId: string, text: string, addressee?: MessageAddressee) => void | string | Promise<void | string>
  onMarkHandled?: (bot: PipBot) => Promise<{ ok: boolean; error?: string } | void> | void
}

export function PipTownSheet({
  bot,
  open,
  onClose,
  isAskMode = false,
  householdId,
  currentPersonId,
  onSendMessage,
  sendMessage,
  onMarkHandled,
}: PipTownSheetProps) {
  const [handleError, setHandleError] = useState<string | null>(null)
  const [localHandled, setLocalHandled] = useState(false)
  const [acknowledged, setAcknowledged] = useState(false)
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyText, setReplyText] = useState('')
  const [isSending, setIsSending] = useState(false)
  const [sentSuccess, setSentSuccess] = useState(false)
  const [sendError, setSendError] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    setLocalHandled(false)
    setHandleError(null)
  }, [bot?.id, bot?.ask, open])

  useEffect(() => {
    if (replyOpen) {
      setTimeout(() => textareaRef.current?.focus(), 50)
    }
  }, [replyOpen])

  if (!bot) return null

  const handleAcknowledge = async () => {
    if (!bot) return
    setHandleError(null)
    setLocalHandled(true)

    try {
      if (onMarkHandled) {
        const res = await onMarkHandled(bot)
        if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
          throw new Error(res.error || 'Failed to mark handled.')
        }
      }
      setAcknowledged(true)
      setTimeout(() => {
        setAcknowledged(false)
        onClose()
      }, 300)
    } catch (err: unknown) {
      setLocalHandled(false)
      const msg = err instanceof Error ? err.message : String(err)
      setHandleError(msg || 'Failed to mark handled.')
    }
  }

  const handleSendReply = async () => {
    const trimmed = replyText.trim()
    if (!trimmed || !bot) return
    setIsSending(true)
    setSendError(null)
    setSentSuccess(false)

    try {
      const personId =
        currentPersonId ||
        (typeof localStorage !== 'undefined' ? localStorage.getItem('hearth.speaker') : null)

      const body = formatReplyBody(bot.name, trimmed, bot.ask)
      const addressee = resolveReplyAddressee(householdId)

      if (onSendMessage) {
        const res = await onSendMessage(body, addressee)
        if (res && typeof res === 'object' && 'ok' in res && !res.ok) {
          throw new Error(res.error || 'Failed to send reply.')
        }
      } else if (sendMessage) {
        if (!personId) {
          throw new Error('Pick who is writing.')
        }
        const err = await sendMessage(personId, body, addressee)
        if (err && typeof err === 'string') {
          throw new Error(err)
        }
      } else {
        throw new Error('Unable to send: no message handler available.')
      }

      setSentSuccess(true)
      setReplyText('')
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err)
      setSendError(msg || 'Failed to send reply.')
    } finally {
      setIsSending(false)
    }
  }

  const isNeedsGage = Boolean(bot.needsGage && !localHandled)
  const title = isAskMode && isNeedsGage ? `Ask from ${bot.name}` : bot.name

  return (
    <Sheet open={open} title={title} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Header with bot badge and location */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: '#fff3e0',
              border: '2px solid #e07a4c',
              display: 'grid',
              placeItems: 'center',
              fontSize: '1.4rem',
            }}
          >
            {getBotEmoji(bot.id)}
          </div>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.15rem' }}>{bot.name}</h3>
            <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--soft)' }}>
              {formatPlace(bot.place)} · {bot.activity}
            </p>
          </div>
        </div>

        {/* Overnight Status Pill */}
        {bot.overnight && (
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              padding: '4px 10px',
              borderRadius: '999px',
              background: '#2c3e50',
              color: '#ffeaa7',
              fontSize: '0.78rem',
              fontWeight: 700,
              alignSelf: 'flex-start',
            }}
          >
            🌙 Overnight Job Active
          </div>
        )}

        {/* Inline Error if Mark Handled fails */}
        {handleError && (
          <div
            role="alert"
            style={{
              padding: '10px 14px',
              borderRadius: '12px',
              background: '#fff2f0',
              border: '1.5px solid #ffa39e',
              color: '#cf1322',
              fontSize: '0.86rem',
              fontWeight: 600,
            }}
          >
            ⚠️ {handleError}
          </div>
        )}

        {/* Needs Gage Callout / Ask Box */}
        {isNeedsGage && bot.ask && (
          <div
            style={{
              padding: '14px',
              borderRadius: '14px',
              background: '#fff9e6',
              border: '1.5px solid #ffa502',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ fontSize: '1.1rem' }}>⚠️</span>
              <strong style={{ color: '#d35400', fontSize: '0.88rem' }}>Gage&apos;s Input Needed</strong>
            </div>
            <p style={{ margin: 0, fontSize: '0.95rem', fontWeight: 600, color: 'var(--ink)' }}>
              &ldquo;{bot.ask}&rdquo;
            </p>
            <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }}>
              <button
                className="btn primary"
                type="button"
                onClick={handleAcknowledge}
                style={{ flex: 1, padding: '8px 14px', fontSize: '0.88rem' }}
              >
                {acknowledged ? '✓ Saved' : 'Mark Handled'}
              </button>
              <button
                className="btn secondary"
                type="button"
                onClick={() => {
                  setReplyOpen(true)
                  setSendError(null)
                }}
                style={{ padding: '8px 16px', fontSize: '0.88rem' }}
              >
                Reply
              </button>
            </div>
          </div>
        )}

        {/* Current Bot Status */}
        <div
          style={{
            padding: '12px 14px',
            borderRadius: '12px',
            background: 'var(--card)',
            border: '1px solid var(--line)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}
        >
          <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--soft)', letterSpacing: '0.04em' }}>
            Current Status
          </span>
          <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.4 }}>
            {bot.status}
          </p>
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <button
              className="btn secondary"
              type="button"
              onClick={() => {
                setReplyOpen(true)
                setSendError(null)
              }}
              style={{ padding: '6px 14px', fontSize: '0.85rem' }}
            >
              Reply
            </button>
          </div>
        </div>

        {/* Reply compose form */}
        {replyOpen && (
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '12px',
              background: 'var(--card)',
              border: '1px solid var(--line)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <label
              htmlFor="piptown-reply-input"
              style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--ink)' }}
            >
              Reply to {bot.name}
            </label>
            <textarea
              id="piptown-reply-input"
              ref={textareaRef}
              rows={3}
              value={replyText}
              onChange={(e) => {
                setReplyText(e.target.value)
                if (sendError) setSendError(null)
              }}
              placeholder={`Write a reply to ${bot.name}…`}
              style={{
                width: '100%',
                boxSizing: 'border-box',
                borderRadius: '8px',
                border: '1px solid var(--line)',
                padding: '8px 10px',
                fontSize: '0.9rem',
                fontFamily: 'inherit',
                resize: 'vertical',
              }}
            />
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <button
                className="btn primary"
                type="button"
                disabled={isSending || !replyText.trim()}
                onClick={handleSendReply}
                style={{ padding: '6px 14px', fontSize: '0.88rem' }}
              >
                {isSending ? 'Sending…' : 'Send'}
              </button>
              <button
                className="text-btn"
                type="button"
                onClick={() => {
                  setReplyOpen(false)
                  setSendError(null)
                }}
                style={{ fontSize: '0.85rem' }}
              >
                Cancel
              </button>
              {sentSuccess && (
                <span
                  style={{
                    color: '#27ae60',
                    fontWeight: 700,
                    fontSize: '0.88rem',
                  }}
                >
                  Sent ✓
                </span>
              )}
            </div>
            {sendError && (
              <p
                role="alert"
                style={{ margin: 0, color: '#e74c3c', fontSize: '0.82rem', fontWeight: 600 }}
              >
                {sendError}
              </p>
            )}
          </div>
        )}

        {/* Close Button */}
        <button
          className="btn"
          type="button"
          onClick={onClose}
          style={{ marginTop: '4px', padding: '10px' }}
        >
          Back to Village
        </button>
      </div>
    </Sheet>
  )
}

function getBotEmoji(id: string): string {
  switch (id) {
    case 'code_pip':
      return '⚒️'
    case 'publish_pip':
      return '📬'
    case 'pip':
      return '🏛️'
    case 'chef_pip':
      return '👨‍🍳'
    case 'house_pip':
      return '🧹'
    case 'clip_pip':
      return '📹'
    case 'visuals_pip':
      return '🎬'
    case 'script_pip':
      return '✍️'
    case 'drop_ship_pip':
      return '📦'
    case 'penny':
      return '🪙'
    case 'putts_pip':
      return '⛳'
    case 'spark':
      return '💡'
    default:
      return '🤖'
  }
}

function formatPlace(place: string): string {
  return place
    .split('_')
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}
