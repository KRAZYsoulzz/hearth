import { useState } from 'react'
import type { NavTab } from '../types.ts'

export interface QuickActionTarget {
  tab: NavTab
  subView?: 'plan' | 'recipes'
  composeReminder?: boolean
}

const ACTIONS: Array<{
  id: string
  emoji: string
  label: string
  target: QuickActionTarget
}> = [
  { id: 'reminder', emoji: '🔔', label: 'New reminder', target: { tab: 'today', composeReminder: true } },
  { id: 'chore', emoji: '🧹', label: 'Chores & Honey-Do', target: { tab: 'chores' } },
  { id: 'dinner', emoji: '🍽️', label: 'Plan dinner', target: { tab: 'meals', subView: 'plan' } },
  { id: 'recipes', emoji: '📖', label: 'Recipe book', target: { tab: 'meals', subView: 'recipes' } },
  { id: 'message', emoji: '💬', label: 'Message House Pip', target: { tab: 'us' } },
]

export function QuickActionFab({
  hidden,
  onSelect,
}: {
  hidden?: boolean
  onSelect: (target: QuickActionTarget) => void
}) {
  const [open, setOpen] = useState(false)
  if (hidden) return null

  return (
    <div className={`kitchen-fab-wrap${open ? ' is-open' : ''}`}>
      {open && (
        <div
          className="kitchen-fab-scrim"
          aria-hidden="true"
          onClick={() => setOpen(false)}
        />
      )}
      {open && (
        <div className="kitchen-fab-menu" role="menu" aria-label="Quick actions">
          {ACTIONS.map((action, idx) => (
            <button
              key={action.id}
              type="button"
              role="menuitem"
              className="kitchen-fab-item"
              style={{ animationDelay: `${idx * 28}ms` }}
              onClick={() => {
                navigator.vibrate?.(10)
                setOpen(false)
                onSelect(action.target)
              }}
            >
              <span className="kitchen-fab-emoji" aria-hidden="true">{action.emoji}</span>
              <span>{action.label}</span>
            </button>
          ))}
        </div>
      )}
      <button
        type="button"
        className="kitchen-fab-btn"
        aria-expanded={open}
        aria-label={open ? 'Close quick actions' : 'Quick add'}
        onClick={() => {
          navigator.vibrate?.(10)
          setOpen((v) => !v)
        }}
      >
        <span className="kitchen-fab-plus" aria-hidden="true">+</span>
      </button>
    </div>
  )
}
