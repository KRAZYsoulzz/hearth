import { useState } from 'react'
import type { PipBot } from './types.ts'
import { Sheet } from '../components/bits.tsx'

interface PipTownSheetProps {
  bot: PipBot | null
  open: boolean
  onClose: () => void
  isAskMode?: boolean
}

export function PipTownSheet({ bot, open, onClose, isAskMode = false }: PipTownSheetProps) {
  const [acknowledged, setAcknowledged] = useState(false)

  if (!bot) return null

  const handleAcknowledge = () => {
    setAcknowledged(true)
    setTimeout(() => {
      setAcknowledged(false)
      onClose()
    }, 600)
  }

  const title = isAskMode && bot.needsGage ? `Ask from ${bot.name}` : bot.name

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

        {/* Needs Gage Callout / Ask Box */}
        {bot.needsGage && bot.ask && (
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
                {acknowledged ? '✓ Saved' : 'Mark Handled / Respond'}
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
            gap: '4px',
          }}
        >
          <span style={{ fontSize: '0.75rem', fontWeight: 800, textTransform: 'uppercase', color: 'var(--soft)', letterSpacing: '0.04em' }}>
            Current Status
          </span>
          <p style={{ margin: 0, fontSize: '0.92rem', lineHeight: 1.4 }}>
            {bot.status}
          </p>
        </div>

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
