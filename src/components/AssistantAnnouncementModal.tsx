import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import type { Person } from '../types.ts'
import { PersonMark } from './Face.tsx'
import { HearthGlassLayer } from './HearthGlass.tsx'

type Props = {
  open: boolean
  householdName: string
  assistantName: string
  honeyDoLabel: string
  missingPeople: Person[]
  totalPeople: number
  onStartProfiles: () => void
  onRemindTomorrow: () => void
  onDontShowAgain: () => void
  onDismissSession: () => void
}

function formatNameList(people: Person[]): string {
  const names = people.map((p) => p.name)
  if (names.length === 0) return ''
  if (names.length === 1) return names[0]
  if (names.length === 2) return `${names[0]} and ${names[1]}`
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`
}

export function AssistantAnnouncementModal({
  open,
  householdName,
  assistantName,
  honeyDoLabel,
  missingPeople,
  totalPeople,
  onStartProfiles,
  onRemindTomorrow,
  onDontShowAgain,
  onDismissSession,
}: Props) {
  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onDismissSession()
    }
    window.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onDismissSession])

  if (!open || typeof document === 'undefined') return null

  const titlePrefix = householdName.trim() ? `${householdName.trim()} now has` : 'Your house now has'
  const readyCount = Math.max(0, totalPeople - missingPeople.length)

  return createPortal(
    <div className="feat-modal-back" onClick={onDismissSession}>
      <div
        className="feat-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="feat-announce-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="sheet-handle-wrap feat-modal-handle" aria-hidden="true">
          <span className="sheet-handle" />
        </div>

        <div className="feat-modal-top">
          <div className="feat-modal-kicker">
            <span>New in Hearth</span>
            <span aria-hidden="true">·</span>
            <span>{assistantName}</span>
          </div>
          <button
            type="button"
            data-glass-host
            className="sheet-close-btn feat-close-btn"
            onClick={onDismissSession}
            aria-label="Close announcement"
          >
            <HearthGlassLayer variant="pill" />
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
              <path d="M18 6 6 18M6 6l12 12" />
            </svg>
          </button>
        </div>

        <div className="feat-modal-scroll">
          <header className="feat-modal-hero">
            <h2 id="feat-announce-title" className="feat-modal-title">
              {titlePrefix} Built-In Intelligence
            </h2>
            <p className="feat-modal-lead">
              Say hello to <strong>{assistantName}</strong>, right inside your <strong>Us</strong> family chat. It is turned on automatically — and if you already link another bot, you can toggle it off anytime in Settings.
            </p>
          </header>

          <div className="feat-list" role="list" aria-label="What the built-in assistant can help with">
            <div className="feat-row" role="listitem">
              <span className="feat-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                  <circle cx="12" cy="13" r="4" />
                </svg>
              </span>
              <div className="feat-copy">
                <strong>Turn recipe photos into Hearth cards</strong>
                <p>Tap the camera icon in Family Chat to snap a cookbook page, handwritten card, or dish — {assistantName} saves a structured card with exact step amounts and timers.</p>
              </div>
            </div>

            <div className="feat-row" role="listitem">
              <span className="feat-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2" />
                  <path d="M7 2v20" />
                  <path d="M21 15V2v0a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7" />
                </svg>
              </span>
              <div className="feat-copy">
                <strong>Plan dinners built for every plate</strong>
                <p>Ask for weeknight ideas or a full meal plan that respects everyone’s allergies, health goals, spice limits, dislikes, and kid portion pulls.</p>
              </div>
            </div>

            <div className="feat-row" role="listitem">
              <span className="feat-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 11l3 3L22 4" />
                  <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
                </svg>
              </span>
              <div className="feat-copy">
                <strong>Update lists just by messaging</strong>
                <p>Ask in chat to add groceries, set a family reminder, schedule a chore, or drop a task onto your {honeyDoLabel}.</p>
              </div>
            </div>

            <div className="feat-row" role="listitem">
              <span className="feat-icon" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z" />
                  <path d="M12 7v5l3 2" />
                </svg>
              </span>
              <div className="feat-copy">
                <strong>Learns your household rhythm</strong>
                <p>Mention your go-to grocery store, busy practice nights, or family quirks once and {assistantName} remembers them for next time.</p>
              </div>
            </div>
          </div>

          <div className="feat-profile-box">
            <div className="feat-profile-avatars" aria-hidden="true">
              {missingPeople.slice(0, 5).map((person) => (
                <span key={person.id} className="feat-avatar-ring">
                  <PersonMark person={person} size={30} />
                </span>
              ))}
            </div>
            <div className="feat-profile-copy">
              <strong>First step: set up your family’s taste profiles</strong>
              <p>
                {missingPeople.length === totalPeople
                  ? `Quick 2-minute tap-through for ${formatNameList(missingPeople)} so recipes and meal plans actually fit your table.`
                  : `${readyCount} of ${totalPeople} set — still need ${formatNameList(missingPeople)} so recipes fit everyone at the table.`}
              </p>
            </div>
          </div>
        </div>

        <footer className="feat-modal-actions">
          <button
            type="button"
            data-glass-host
            className="btn btn-sm btn-accent feat-primary-btn"
            onClick={onStartProfiles}
          >
            <HearthGlassLayer variant="cta" optics={{ tintColor: '#e07a4c' }} />
            <span>Set up family profiles</span>
          </button>
          <div className="feat-secondary-row">
            <button
              type="button"
              data-glass-host
              className="btn btn-sm secondary feat-secondary-btn"
              onClick={onRemindTomorrow}
            >
              <HearthGlassLayer variant="pill" />
              <span>Remind me tomorrow</span>
            </button>
            <button
              type="button"
              data-glass-host
              className="btn btn-sm secondary feat-secondary-btn"
              onClick={onDontShowAgain}
            >
              <HearthGlassLayer variant="pill" />
              <span>Don’t show again</span>
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
