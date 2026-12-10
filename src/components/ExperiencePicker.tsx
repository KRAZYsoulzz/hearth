import { useState } from 'react'
import { EXPERIENCES, type ExperienceId } from '../lib/experience.ts'
import { useExperience } from '../state/ExperienceContext.tsx'
import { Sheet } from './bits.tsx'

function SystemThumb() {
  const [imgHidden, setImgHidden] = useState(false)
  return (
    <div className="exp-thumb exp-thumb-system" aria-hidden="true">
      {!imgHidden && (
        <img src="/assets/system/system-thumb.webp" alt="" onError={() => setImgHidden(true)} />
      )}
      <div className="exp-th-sys-frame">
        <span className="exp-th-sys-head">[ ! ] SYSTEM</span>
        <span className="exp-th-sys-bar"><i /></span>
      </div>
    </div>
  )
}

function ExperienceThumb({ id }: { id: ExperienceId }) {
  if (id === 'house') {
    return (
      <div className="exp-thumb exp-thumb-manor" aria-hidden="true">
        <img src="/assets/flagship/manor-day.webp" alt="" className="exp-th-manor-day" />
        <img src="/assets/flagship/manor-night.webp" alt="" className="exp-th-manor-night" />
        <span className="exp-th-manor-scrim" />
      </div>
    )
  }
  if (id === 'fridge') {
    return (
      <div className="exp-thumb exp-thumb-art" aria-hidden="true">
        <img src="/assets/fridge/fridge-thumb.webp" alt="" />
      </div>
    )
  }
  if (id === 'pocket') {
    return (
      <div className="exp-thumb exp-thumb-art" aria-hidden="true">
        <img src="/assets/pocket/pocket-thumb.webp" alt="" />
      </div>
    )
  }
  if (id === 'system') {
    return <SystemThumb />
  }
  return (
    <div className="exp-thumb exp-thumb-classic" aria-hidden="true">
      <div className="exp-th-tiles">
        <span />
        <span className="warm" />
        <span />
      </div>
      <div className="exp-th-card" />
      <div className="exp-th-tabbar" />
    </div>
  )
}

export function ExperienceGrid({ onSelect }: { onSelect?: (id: ExperienceId) => void }) {
  const { experience, setExperience } = useExperience()
  return (
    <div className="exp-grid" role="radiogroup" aria-label="App layout and style">
      {EXPERIENCES.map((item) => {
        const active = experience === item.id
        return (
          <button
            key={item.id}
            type="button"
            role="radio"
            aria-checked={active}
            className={`exp-card${active ? ' is-active' : ''}${item.id === 'house' ? ' is-flagship' : ''}`}
            onClick={() => {
              setExperience(item.id)
              onSelect?.(item.id)
            }}
          >
            <ExperienceThumb id={item.id} />
            <div className="exp-card-body">
              <div className="exp-card-top">
                <strong>{item.name}</strong>
                <span className={`exp-card-badge${item.id === 'house' && !active ? ' is-gold' : ''}`}>
                  {active ? '✓ Active' : item.badge}
                </span>
              </div>
              <span className="exp-card-tag">{item.tagline}</span>
            </div>
          </button>
        )
      })}
    </div>
  )
}

export function ExperienceSheet({
  open,
  onClose,
}: {
  open: boolean
  onClose: () => void
}) {
  return (
    <Sheet open={open} title="Choose Your Hearth" onClose={onClose}>
      <div className="stack" style={{ gap: '12px' }}>
        <p className="meta" style={{ fontSize: '0.84rem' }}>
          5 completely different builds — same family data, Light &amp; Dark in every one.
        </p>
        <ExperienceGrid onSelect={() => onClose()} />
      </div>
    </Sheet>
  )
}

export function PaletteIcon({ size = 17 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="13.5" cy="6.5" r="0.7" fill="currentColor" />
      <circle cx="17.5" cy="10.5" r="0.7" fill="currentColor" />
      <circle cx="8.5" cy="7.5" r="0.7" fill="currentColor" />
      <circle cx="6.5" cy="12.5" r="0.7" fill="currentColor" />
      <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2Z" />
    </svg>
  )
}
